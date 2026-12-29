use rfd::FileDialog;
use serde::{Deserialize, Serialize};
use std::{
    fs::{self, File},
    io::{BufRead, BufReader, Read},
    path::{Path, PathBuf},
    process::{Command, Stdio},
    sync::{
        atomic::{AtomicBool, Ordering},
        Mutex,
    },
    thread,
    time::{Duration, UNIX_EPOCH},
};
use tauri::{AppHandle, Emitter, Manager};
use tempfile::{NamedTempFile, TempDir};

mod captions;
pub mod desk;
pub mod shelf;
pub mod assistant;
pub mod extras;
pub mod finish;
pub mod environment;
mod look;
mod matching;
mod montage;
mod styling;
mod vision;
pub mod reference;
#[cfg(test)]
mod roundtrip;
mod speech;

type Result<T> = std::result::Result<T, String>;
const VIDEO: &[&str] = &["mp4", "mov", "m4v", "mkv", "webm", "avi"];
const RATE: u32 = 30;
const LIMIT: u32 = RATE * 60 * 60;
const MAX_PROJECT_BYTES: u64 = 8_000_000;
const CANCELLED: &str = "Cancelled.";
fn err(e: impl std::fmt::Display) -> String {
    e.to_string()
}

// Windows can briefly refuse an atomic replacement while a reader holds
// the old file open. Retry the same completed file without deleting either
// version or releasing the caller's revision lock.
fn replace_saved_file(mut temp: NamedTempFile, path: &Path) -> Result<()> {
    let mut backoff = [20, 40, 80, 160, 320, 400].into_iter();
    loop {
        match temp.persist(path) {
            Ok(_) => return Ok(()),
            Err(e) if cfg!(windows) && matches!(e.error.raw_os_error(), Some(5 | 32 | 33)) => {
                let Some(ms) = backoff.next() else {
                    return Err(format!("Windows could not save {}. Close other programs using the file or check folder permissions, then try again.", path.display()));
                };
                temp = e.file;
                thread::sleep(Duration::from_millis(ms));
            }
            Err(e) => return Err(err(e)),
        }
    }
}

fn lower_hex(bytes: &[u8]) -> String {
    use std::fmt::Write;
    let mut id = String::with_capacity(bytes.len() * 2);
    for byte in bytes {
        write!(&mut id, "{byte:02x}").expect("format into String");
    }
    id
}

#[derive(Clone, Copy, Debug, Serialize, Deserialize, PartialEq)]
struct Span {
    start: u32,
    end: u32,
}

#[derive(Serialize, Deserialize, Debug, Clone)]
pub struct Edit {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    design: Option<finish::Design>,
    #[serde(default,skip_serializing_if="Option::is_none")]
    transcript: Option<captions::Track>,
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    manual_only: bool,
    #[serde(default,skip_serializing_if="Vec::is_empty")]
    masks:Vec<extras::Mask>,
    threshold: i32,
    gap: u32,
    padding: u32,
    cuts: Vec<Span>,
    protected: Vec<Span>,
    kept: Vec<Span>,
    manual: Vec<Span>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    inserts: Vec<montage::Insert>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    hidden: Vec<usize>,
}

impl Edit {
    fn check(&self, frames: u32) -> Result<u32> {
        if let Some(d) = &self.design { d.validate()?; }
        if let Some(t)=&self.transcript { t.check(frames)?; }
        extras::validate(&self.masks,frames)?;
        if !(-60..=-15).contains(&self.threshold)
            || !(6..=90).contains(&self.gap)
            || self.padding > 12
        {
            return Err("Invalid Auto Trim settings.".into());
        }
        for spans in [&self.cuts, &self.protected, &self.kept, &self.manual] {
            if spans.len() > 3000
                || spans.iter().any(|x| x.start >= x.end || x.end > frames)
                || spans.windows(2).any(|p| p[0].end > p[1].start)
            {
                return Err("Invalid or overly complex edit ranges.".into());
            }
        }
        let mut left = frames;
        for cut in &self.cuts {
            if self
                .protected
                .iter()
                .chain(&self.kept)
                .any(|x| x.start < cut.end && x.end > cut.start)
            {
                return Err("A cut overlaps a protected or kept moment.".into());
            }
            left -= cut.end - cut.start;
        }
        if left == 0 {
            return Err("Keep at least one frame.".into());
        }
        Ok(left)
    }
}

#[derive(Serialize, Deserialize, PartialEq, Clone)]
struct Source {
    path: PathBuf,
    bytes: u64,
    modified: u64,
}

impl Source {
    fn read(path: &Path) -> Result<Self> {
        let ext = path
            .extension()
            .and_then(|e| e.to_str())
            .unwrap_or("")
            .to_ascii_lowercase();
        if !local(path) || !VIDEO.contains(&ext.as_str()) {
            return Err("Select a local MP4, MOV, MKV, WebM, M4V or AVI video.".into());
        }
        Self::snapshot(path)
    }
    fn snapshot(path: &Path) -> Result<Self> {
        let m = fs::metadata(path)
            .map_err(|_| format!("Missing file. Restore {} to its original folder.", path.display()))?;
        if !m.is_file() {
            return Err("Select a media file.".into());
        }
        let modified = m
            .modified()
            .map_err(err)?
            .duration_since(UNIX_EPOCH)
            .map_err(err)?
            .as_millis() as u64;
        Ok(Self {
            path: path.into(),
            bytes: m.len(),
            modified,
        })
    }
    fn verify(&self) -> Result<()> {
        if &Self::read(&self.path)? != self {
            return Err("The source changed. Reimport the video to avoid mistimed cuts.".into());
        }
        Ok(())
    }
}

#[derive(Serialize, Deserialize)]
struct Project {
    version: u8,
    source: Source,
    edit: Edit,
    frames: u32,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    montage: Option<montage::Montage>,
}
impl Project {
    fn load(path: &Path) -> Result<Self> {
        if fs::metadata(path).map_err(err)?.len() > MAX_PROJECT_BYTES {
            return Err("Project file too large.".into());
        }
        let mut p: Self = serde_json::from_reader(File::open(path).map_err(err)?)
            .map_err(|_| "Unreadable HeyNerd project.")?;
        if !matches!((p.version, &p.montage), (1, None) | (2 | 3, Some(_)) | (4 | 5, _)) || p.frames > LIMIT {
            return Err("Unsupported project version or length.".into());
        }
        montage::validate(p.montage.as_ref(), &p.edit, p.frames)?;
        // Only remap the former built-in sample. The original fingerprint still has to match.
        if !p.source.path.exists()
            && p.source.path == workspace().join("Tools/HeyNerdStudio/examples/Last ride.mp4")
        {
            p.source.path = example();
        }
        p.source.verify()?;
        Ok(p)
    }
}

#[derive(Serialize, Clone)]
pub struct Loaded {
    fingerprint: String,
    name: String,
    id: String,
    proxy: PathBuf,
    width: u32,
    height: u32,
    frames: u32,
    audio: bool,
    peaks: Vec<f32>,
    edit: Option<Edit>,
    example: bool,
    poster: Option<PathBuf>,
    strip: Option<PathBuf>,
    tiles: u32,
    montage: Option<montage::Summary>,
}
struct Clip {
    trial: Option<NamedTempFile>,
    source: Source,
    pixel_aspect: f64,
    montage: Option<montage::Montage>,
    info: Loaded,
    preview: Option<NamedTempFile>,
    dir: TempDir,
}
#[derive(Default)]
pub struct EditorState {
    reference: Mutex<Vec<reference::Scan>>,
    temporary_art: Mutex<Option<TempDir>>,
    clip: Mutex<Option<Clip>>,
    recent: Mutex<Vec<PathBuf>>,
    staged: Mutex<std::collections::HashSet<PathBuf>>,
    busy: AtomicBool,
    stop: AtomicBool,
}
impl EditorState {
    pub fn clear(&self) {
        self.stop.store(true, Ordering::SeqCst);
        self.temporary_art.lock().unwrap().take();
        self.reference.lock().unwrap().clear();
        self.clip.lock().unwrap().take();
    }
    fn job<T>(&self, f: impl FnOnce() -> Result<T>) -> Result<T> {
        if self.busy.swap(true, Ordering::SeqCst) {
            return Err("A job is already running.".into());
        }
        self.stop.store(false, Ordering::SeqCst);
        let result = f();
        self.busy.store(false, Ordering::SeqCst);
        result
    }
}

fn command(name: &str) -> Command {
    media_command(name, "mov,mp4,m4a,3gp,3g2,mj2,matroska,webm,avi")
}

fn media_command(name: &str, formats: &str) -> Command {
    let mut c = Command::new(environment::media_tool(name));
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        c.creation_flags(0x08000000);
    }
    c.stdin(Stdio::null()).args([
        "-v",
        "error",
        "-protocol_whitelist",
        "file,pipe",
        "-format_whitelist",
        formats,
    ]);
    c
}

fn probe(path: &Path) -> Result<serde_json::Value> {
    probe_video(path,false)
}

fn probe_video(path:&Path,description:bool) -> Result<serde_json::Value> {
    let mut entries=String::from("stream=codec_type,width,height,sample_aspect_ratio,nb_frames,duration,color_transfer:stream_disposition=attached_pic:stream_side_data=rotation:format=duration");
    if description {
        entries.push_str(":format_tags=title,description,keywords,subject");
    }
    let output=command("ffprobe").args(["-show_entries",&entries,"-of","json","-i"])
        .arg(path).output().map_err(|_|"FFprobe is missing. Open Settings and choose Set up tools to install the video engine.")?;
    if !output.status.success() {
        return Err("Cannot read this video. Try another local file.".into());
    }
    serde_json::from_slice(&output.stdout).map_err(err)
}

type Progress<'a> = &'a (dyn Fn(&str) + Sync);

fn pixel_aspect_ratio(video:&serde_json::Value)->f64 {
    video["sample_aspect_ratio"].as_str()
        .and_then(|ratio| ratio.split_once(':'))
        .and_then(|(x,y)| Some(x.parse::<f64>().ok()? / y.parse::<f64>().ok()?))
        .filter(|ratio| ratio.is_finite() && *ratio > 0.)
        .unwrap_or(1.)
}

fn is_quarter_turn(video:&serde_json::Value)->bool {
    video["side_data_list"].as_array().is_some_and(|data| {
        data.iter()
            .any(|s| s["rotation"].as_i64().unwrap_or(0).unsigned_abs() % 180 == 90)
    })
}

fn run(
    cmd: &mut Command,
    stop: &AtomicBool,
    folder: &Path,
    step: &str,
    seconds: f64,
    progress: Progress,
) -> Result<()> {
    if stop.load(Ordering::SeqCst) {
        return Err(CANCELLED.into());
    }
    progress(step);
    let log = NamedTempFile::new_in(folder).map_err(err)?;
    let mut child = cmd
        .args(["-progress", "pipe:1", "-nostats"])
        .stdout(Stdio::piped())
        .stderr(log.reopen().map_err(err)?)
        .spawn()
        .map_err(|e| format!("Could not run FFmpeg: {e}"))?;
    let pipe = child.stdout.take().unwrap();
    thread::scope(|scope| {
        scope.spawn(move || {
            for line in BufReader::new(pipe)
                .lines()
                .map_while(std::result::Result::ok)
            {
                if let Some(us) = line
                    .strip_prefix("out_time_us=")
                    .and_then(|v| v.parse::<u64>().ok())
                {
                    let percent = ((us as f64 / 10000.) / seconds).min(100.) as u32;
                    progress(&format!("{step}  {percent}%"));
                }
            }
        });
        loop {
            if stop.load(Ordering::SeqCst) {
                let _ = child.kill();
                let _ = child.wait();
                return Err(CANCELLED.into());
            }
            if let Some(status) = child.try_wait().map_err(err)? {
                return if status.success() {
                    Ok(())
                } else {
                    let mut text = String::new();
                    let _ = log
                        .reopen()
                        .map_err(err)?
                        .take(500)
                        .read_to_string(&mut text);
                    Err(format!("FFmpeg could not finish. {}", text.trim()))
                };
            }
            thread::sleep(Duration::from_millis(50));
        }
    })
}

fn local(path: &Path) -> bool {
    #[cfg(windows)]
    if !matches!(path.components().next(),Some(std::path::Component::Prefix(p)) if matches!(p.kind(),std::path::Prefix::Disk(_)))
    {
        return false;
    }
    path.is_absolute()
}

fn workspace() -> PathBuf {
    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir)=exe.parent(){
            if dir.join("portable.flag").is_file() { return dir.join("Workspace"); }
            if dir.join("installed.flag").is_file(){
                return std::env::var_os("LOCALAPPDATA").map(PathBuf::from).unwrap_or_else(||dir.to_owned()).join("HeyNerdEdits").join("Workspace")
            }
        }
        if let Some(root) = exe
            .ancestors()
            .nth(3)
            .filter(|p| p.join("Tools/HeyNerdEdits").is_dir())
        {
            return root.to_owned();
        }
    }
    if !cfg!(test) && !cfg!(debug_assertions){
        return std::env::var_os("LOCALAPPDATA").map(PathBuf::from).unwrap_or_else(std::env::temp_dir).join("HeyNerdEdits").join("Workspace");
    }
    Path::new(env!("CARGO_MANIFEST_DIR"))
        .ancestors()
        .nth(3)
        .unwrap()
        .to_owned()
}

fn example() -> PathBuf {
    if let Some(sample)=std::env::current_exe().ok().and_then(|p|p.parent().map(|d|d.join("examples/Last ride.mp4"))).filter(|p|p.is_file()){return sample}
    workspace().join("Tools").join("HeyNerdEdits").join("examples").join("Last ride.mp4")
}

pub fn cache() -> Result<PathBuf> {
    let path = workspace().join("Cache").join("Rendering").join("HeyNerdEdits");
    fs::create_dir_all(&path).map_err(err)?;
    Ok(path)
}

fn prepare(path: PathBuf, stop: &AtomicBool, progress: Progress) -> Result<Clip> {
    if !local(&path) {
        return Err("Choose a local file on this computer.".into());
    }
    let project = if path
        .extension()
        .is_some_and(|e| e.eq_ignore_ascii_case("hncut"))
    {
        Some(Project::load(&path)?)
    } else {
        None
    };
    let source = match &project {
        Some(p) => p.source.clone(),
        None => Source::read(&path)?,
    };
    let metadata = probe(&source.path)?;
    let streams = metadata["streams"].as_array().ok_or("No streams found.")?;
    let video = streams
        .iter()
        .find(|v| v["codec_type"] == "video" && v["disposition"]["attached_pic"] != 1)
        .ok_or("No video track found.")?;
    if matches!(
        video["color_transfer"].as_str(),
        Some("smpte2084" | "arib-std-b67")
    ) {
        return Err("This clip is HDR. Choose an SDR copy to preserve the intended colors.".into());
    }
    let mut width = video["width"].as_u64().unwrap_or_default() as u32;
    let mut height = video["height"].as_u64().unwrap_or_default() as u32;
    let mut pixel_aspect = pixel_aspect_ratio(video);
    if is_quarter_turn(video) {
        std::mem::swap(&mut width, &mut height);
        pixel_aspect = pixel_aspect.recip();
    }
    let audio = streams.iter().any(|s| s["codec_type"] == "audio");
    let seconds = metadata["format"]["duration"]
        .as_str()
        .and_then(|x| x.parse::<f64>().ok())
        .unwrap_or(0.);
    if !seconds.is_finite() || seconds <= 0. || seconds > 3600. {
        return Err("Choose a video with a known duration of up to one hour.".into());
    }
    let dir = TempDir::new_in(cache()?).map_err(err)?;
    let proxy = dir.path().join("source.mp4");
    let mut c = command("ffmpeg");
    c.arg("-i").arg(&source.path).args([
        "-map", "0:V:0", "-vf",
        "fps=30:start_time=0,scale='min(1280,iw)':'min(1280,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2:reset_sar=1,format=yuv420p",
        "-c:v", "libx264", "-preset", "ultrafast", "-crf", "21", "-g", "15", "-threads", "4",
        "-frames:v", "108001",
    ]);
    if audio {
        // Don't pad the proxy: FFmpeg can queue seconds of extra AAC after the final picture.
        // The edit graph below adds silence only up to the measured frame count.
        let video_seconds = video["duration"].as_str().and_then(|d|d.parse::<f64>().ok())
            .filter(|d|d.is_finite() && *d>0.).unwrap_or(seconds);
        let ceiling = (video_seconds * RATE as f64).round() as u64 * 1600;
        c.args(["-map","0:a:0","-c:a","aac","-af",
            &format!("aresample=48000:async=1:first_pts=0,atrim=end_sample={ceiling}"),"-ac","2"]);
    }
    c.args(["-map_metadata","-1","-map_chapters","-1","-movflags","+faststart"]).arg(&proxy);
    run(
        &mut c,
        stop,
        dir.path(),
        "Preparing video",
        seconds,
        progress,
    )?;
    let data = probe(&proxy)?;
    let frames = data["streams"][0]["nb_frames"]
        .as_str()
        .and_then(|n| n.parse::<u32>().ok())
        .ok_or("Could not count preview frames.")?;
    if frames == 0 || frames > LIMIT || project.as_ref().is_some_and(|p| p.frames != frames) {
        return Err("Duration mismatch. Reimport the original clip.".into());
    }
    let mut peaks = vec![0.0f32; frames as usize];
    let strip = dir.path().join("frames.jpg");
    let poster = dir.path().join("poster.jpg");
    let tiles = frames.min(48);
    let filter=format!("fps={}/{frames}:round=up,scale=128:72:force_original_aspect_ratio=increase,crop=128:72,tile={tiles}x1",RATE*tiles);
    let pcm = dir.path().join("analysis.pcm");
    let mut analysis = command("ffmpeg");
    analysis
        .arg("-i")
        .arg(&proxy)
        .args([
            "-map",
            "0:v:0",
            "-vf",
            &filter,
            "-frames:v",
            "1",
            "-q:v",
            "3",
            "-update",
            "1",
        ])
        .arg(&strip)
        .args(["-map","0:v:0","-frames:v","1","-q:v","2","-update","1"])
        .arg(&poster);
    if audio {
        analysis
            .args(["-map", "0:a:0", "-ac", "2", "-ar", "12000", "-f", "s16le"])
            .arg(&pcm);
    }
    run(
        &mut analysis,
        stop,
        dir.path(),
        "Reading timeline",
        seconds,
        progress,
    )?;
    if audio {
        let mut reader = BufReader::new(File::open(&pcm).map_err(err)?);
        // Take the louder of both channels; a mono downmix can cancel speech.
        let mut bytes = [0u8; 1600];
        for peak in &mut peaks {
            if reader.read_exact(&mut bytes).is_err() {
                break;
            }
            *peak = bytes
                .as_chunks::<2>().0.iter()
                .map(|&v| i16::from_le_bytes(v).unsigned_abs())
                .max()
                .unwrap_or(0) as f32
                / 32768.;
        }
        drop(reader);
        let _ = fs::remove_file(pcm);
    }
    source.verify()?;
    if stop.load(Ordering::SeqCst) {
        return Err(CANCELLED.into());
    }
    let id = dir
        .path()
        .file_name()
        .unwrap()
        .to_string_lossy()
        .into_owned();
    let name = source
        .path
        .file_name()
        .unwrap()
        .to_string_lossy()
        .into_owned();
    let (edit, montage) = match project {
        Some(p) => (Some(p.edit), p.montage),
        None => (None, None),
    };
    use sha2::{Sha256,Digest};
    let info = Loaded {
        fingerprint: lower_hex(&Sha256::digest(serde_json::to_vec(&source).map_err(err)?)),
        name,
        id,
        proxy,
        width,
        height,
        frames,
        audio,
        peaks,
        edit,
        montage: montage.as_ref().map(|m| m.summary((width, height))),
        example: source.path == example(),
        poster: poster.is_file().then_some(poster),
        strip: strip.is_file().then_some(strip),
        tiles,
    };
    Ok(Clip { source, dir, info, pixel_aspect, montage, preview: None, trial: None })
}

// Frame n in the 30 fps video corresponds to exactly 1,600 samples at 48 kHz.
// Use the same selection expression for video, audio, draft and final output.
fn encode(
    clip: &Clip,
    edit: &Edit,
    preview: bool,
    temporary_art: Option<&Path>,
    dest: &Path,
    stop: &AtomicBool,
    progress: Progress,
) -> Result<()> {
    let frames = montage::validate(clip.montage.as_ref(), edit, clip.info.frames)?;
    clip.source.verify()?;
    let input = if preview {
        &clip.info.proxy
    } else {
        &clip.source.path
    };
    let keep = if edit.cuts.is_empty() {
        "1".into()
    } else {
        let tests: Vec<_> = edit
            .cuts
            .iter()
            .map(|x| format!("between(n,{},{})", x.start, x.end - 1))
            .collect();
        format!("not({})", tests.join("+"))
    };
    let cleanup=extras::filters(input,&edit.masks)?;
    let mut graph=format!("[0:V:0]fps=30:start_time=0,trim=end_frame={},{cleanup}select='{keep}',setpts=N/(30*TB),pad=ceil(iw/2)*2:ceil(ih/2)*2,format=yuv420p",clip.info.frames);
    let mut c = command("ffmpeg");
    c.current_dir(clip.dir.path()).arg("-i").arg(input);
    if let Some(montage) = &clip.montage {
        progress("Preparing supporting visuals");
        montage.add_inputs(clip, edit, preview, &mut c, &mut graph, stop)?;
    }
    if clip.montage.is_none() && edit.design.as_ref().is_some_and(|d| d.mirror) { graph.push_str(",hflip"); }
    if let Some(design) = &edit.design {
        design.composite(&mut c, &mut graph, preview, frames, temporary_art)?;
    }
    if let Some(t)=&edit.transcript { t.render(clip,&mut graph,edit)?; }
    graph.push_str("[v]");
    let music = edit.design.as_ref().and_then(|d| d.audio.as_ref());
    if clip.info.audio {
        let gain = edit.design.as_ref().map_or(1., |d| f64::from(d.voice)/100.);
        let label = if music.is_some() { "dialogue" } else { "a" };
        let mut mix=String::new();
        let polish=edit.design.as_ref().is_some_and(|d|d.polish);
        if polish {
            mix.push_str(",highpass=f=75,acompressor=threshold=0.12:ratio=2.5:attack=10:release=170:makeup=1.3");
        }
        if gain!=1. { mix.push_str(&format!(",volume={gain}")); }
        if (polish||gain>1.) && music.is_none() {
            mix.push_str(",alimiter=limit=0.95:level=false:latency=1");
        }
        graph.push_str(&format!(";[0:a:0]aresample=48000:async=1:first_pts=0,apad,atrim=end_sample={},asetnsamples=n=1600:p=1,aselect='{keep}',asetpts=N/SR/TB{mix}[{label}]",clip.info.frames*1600));
    }
    if let Some(bed) = music { bed.mix(&mut c, &mut graph, clip.info.audio, frames)?; }
    let audio = clip.info.audio || music.is_some();
    let script = clip.dir.path().join("edit.ffgraph");
    fs::write(&script, graph).map_err(err)?;
    c.arg("-/filter_complex")
        .arg(script)
        .args(["-map", "[v]"]);
    if audio {
        c.args(["-map", "[a]", "-c:a", "aac", "-b:a", "192k", "-ac", "2"]);
    }
    c.args([
        "-c:v",
        "libx264",
        "-preset",
        if preview { "ultrafast" } else { "veryfast" },
        "-crf",
        if preview { "22" } else { "18" },
        "-threads",
        "4",
        "-map_metadata",
        "-1",
        "-map_chapters",
        "-1",
        "-movflags",
        "+faststart",
        "-f",
        "mp4",
        "-y",
    ])
    .arg(dest);
    let step = if preview {
        "Building edited preview"
    } else {
        "Exporting MP4"
    };
    run(
        &mut c,
        stop,
        clip.dir.path(),
        step,
        frames as f64 / RATE as f64,
        progress,
    )?;
    let output = probe(dest)?;
    if output["streams"][0]["nb_frames"]
        .as_str()
        .and_then(|n| n.parse::<u32>().ok())
        != Some(frames)
    {
        return Err("Frame count did not match the edit. Output discarded.".into());
    }
    if audio
        && !output["streams"][1]["duration"]
            .as_str()
            .and_then(|d| d.parse::<f64>().ok())
            .is_some_and(|s| (s * RATE as f64 - frames as f64).abs() <= 1.)
    {
        return Err("Audio did not match the timeline. Output discarded.".into());
    }
    clip.source.verify()?;
    if let Some(montage) = &clip.montage {
        montage.verify(clip.info.frames)?;
    }
    if stop.load(Ordering::SeqCst) {
        return Err(CANCELLED.into());
    }
    Ok(())
}

#[tauri::command]
pub fn cancel(state: tauri::State<EditorState>) {
    state.stop.store(true, Ordering::SeqCst);
}

#[tauri::command]
pub fn close_clip(app: AppHandle, state: tauri::State<EditorState>) -> Result<()> {
    state.job(|| {
        if let Some(clip) = state.clip.lock().unwrap().take() {
            let _ = app.asset_protocol_scope().forbid_directory(clip.dir.path(), false);
        }
        Ok(())
    })
}

#[derive(Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Input {
    File,
    Auto,
    Project,
    Example,
}

#[tauri::command]
pub async fn open_clip(
    app: AppHandle,
    input: Input,
    files: Option<Vec<PathBuf>>,
    recipe: Option<reference::Recipe>,
    options: Option<montage::Options>,
) -> Result<Option<Loaded>> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<EditorState>();
        state.job(|| {
            let mut visuals = None;
            let path = match input {
                Input::Auto => {
                    if let Some(style) = &recipe {
                        style.check()?;
                    }
                    let (main, paths) = state.selection(files.unwrap_or_default())?;
                    if !paths.is_empty() {
                        visuals = Some(montage::select(&main, paths)?);
                    } else if recipe.is_some() && montage::extension(&main) != "hncut" {
                        visuals = Some(Vec::new());
                    }
                    Some(main)
                }
                Input::Example => Some(example()),
                Input::Project => output_dialog(&app)?
                    .set_title("Open HeyNerd project")
                    .add_filter("HeyNerd project", &["hncut"]).pick_file(),
                Input::File => dialog(&app)?
                    .set_directory(workspace())
                    .set_title("Open video or HeyNerd project")
                    .add_filter(
                        "Video or project",
                        &["mp4", "mov", "m4v", "mkv", "webm", "avi", "hncut"],
                    )
                    .pick_file(),
            };
            let Some(path) = path else { return Ok(None) };
            let progress = |step: &str| {
                let _ = app.emit("step", step);
            };
            let mut clip = prepare(path, &state.stop, &progress)?;
            if let Some(files) = visuals {
                let montage = montage::Montage::new(
                    &clip, files, recipe, options.unwrap_or_default(), &state.stop, &progress,
                )?;
                clip.info.montage = Some(montage.summary((clip.info.width,clip.info.height)));
                clip.montage = Some(montage);
            }
            let scope = app.asset_protocol_scope();
            scope.allow_file(&clip.info.proxy).map_err(err)?;
            if let Some(strip) = &clip.info.strip {
                scope.allow_file(strip).map_err(err)?;
            }
            if let Some(poster) = &clip.info.poster {
                scope.allow_file(poster).map_err(err)?;
            }
            let loaded = Loaded {
                peaks: std::mem::take(&mut clip.info.peaks),
                ..clip.info.clone()
            };
            if let Some(previous) = state.clip.lock().unwrap().replace(clip) {
                let _ = scope.forbid_directory(previous.dir.path(), false);
            }
            Ok(Some(loaded))
        })
    })
    .await
    .map_err(err)?
}

fn dialog(app: &AppHandle) -> Result<FileDialog> {
    let window = app.get_webview_window("main").ok_or("The Hey Nerd Edits window is closed.")?;
    Ok(FileDialog::new().set_parent(&window))
}

fn output_dir() -> Result<PathBuf> {
    let folder = workspace().join("In Processing").join("Hey Nerd Edits");
    fs::create_dir_all(&folder).map_err(err)?;
    Ok(folder)
}

fn output_dialog(app: &AppHandle) -> Result<FileDialog> {
    // The Windows shell ignores mixed / and \ separators and falls back to Documents.
    Ok(dialog(app)?.set_directory(output_dir()?.canonicalize().map_err(err)?))
}

fn export_name(folder: &Path, stem: &str, auto: bool) -> String {
    let task = if auto { "Auto Edit" } else { "Edited" };
    let base = format!("{stem} - {task}");
    let mut name = format!("{base}.mp4");
    let mut number = 2;
    while folder.join(&name).exists() {
        name = format!("{base} ({number}).mp4");
        number += 1;
    }
    name
}

fn output_folder<'a>(path: &'a Path, extension: &str) -> Result<&'a Path> {
    if !local(path)
        || !path
            .extension()
            .is_some_and(|x| x.eq_ignore_ascii_case(extension))
    {
        return Err(format!("Choose a local .{extension} filename."));
    }
    let parent = path.parent().ok_or("Select a destination folder.")?;
    let folder = parent.canonicalize().map_err(err)?;
    if workspace()
        .join("NAH RAW")
        .canonicalize()
        .is_ok_and(|raw| folder.starts_with(raw))
    {
        return Err("NAH RAW is read-only. Save your work in In Processing.".into());
    }
    Ok(parent)
}

fn write_project(clip: &Clip, edit: Edit, path: &Path) -> Result<()> {
    montage::validate(clip.montage.as_ref(), &edit, clip.info.frames)?;
    extras::expanded(&edit.masks)?;
    clip.source.verify()?;
    let file = NamedTempFile::new_in(output_folder(path, "hncut")?).map_err(err)?;
    let project = Project {
        version: if edit.design.is_some() || edit.transcript.is_some() || edit.masks.iter().any(|m| !m.path.is_empty()) { 5 } else if !edit.masks.is_empty() { 4 } else if clip.montage.is_some() { 3 } else { 1 },
        montage: clip.montage.clone(),
        source: clip.source.clone(),
        edit,
        frames: clip.info.frames,
    };
    serde_json::to_writer_pretty(file.as_file(), &project).map_err(err)?;
    if file.as_file().metadata().map_err(err)?.len() > MAX_PROJECT_BYTES {
        return Err("This project exceeds the 8 MB limit. Try a shorter recording.".into());
    }
    file.as_file().sync_all().map_err(err)?;
    replace_saved_file(file, path)
}

#[tauri::command]
pub async fn save_project(app: AppHandle, id: String, edit: Edit) -> Result<Option<PathBuf>> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<EditorState>();
        state.job(|| {
            let guard = state.clip.lock().unwrap();
            let clip = guard
                .as_ref()
                .filter(|c| c.info.id == id)
                .ok_or("Open the clip again.")?;
            let stem = clip.source.path.file_stem().unwrap().to_string_lossy();
            let Some(path) = output_dialog(&app)?
                .set_title("Save HeyNerd project")
                .set_file_name(format!("{stem}.hncut"))
                .add_filter("HeyNerd project", &["hncut"])
                .save_file()
            else {
                return Ok(None);
            };
            write_project(clip, edit, &path)?;
            shelf::remember(&state,&path);
            Ok(Some(path))
        })
    })
    .await
    .map_err(err)?
}

fn export(
    clip: &Clip,
    edit: &Edit,
    path: &Path,
    stop: &AtomicBool,
    progress: Progress,
) -> Result<()> {
    let parent = output_folder(path, "mp4")?;
    if path.exists() {
        return Err("Choose a new MP4 filename. Existing files are never replaced.".into());
    }
    let file = NamedTempFile::new_in(parent).map_err(err)?;
    encode(clip, edit, false, None, file.path(), stop, progress)?;
    file.persist_noclobber(path).map_err(err)?;
    Ok(())
}

#[tauri::command]
pub async fn render(
    app: AppHandle,
    id: String,
    edit: Edit,
    preview: bool,
) -> Result<Option<PathBuf>> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<EditorState>();
        state.job(|| {
            let mut guard = state.clip.lock().unwrap();
            let clip = guard
                .as_mut()
                .filter(|c| c.info.id == id)
                .ok_or("Open the clip again.")?;
            let folder = clip.dir.path();
            let progress = |step: &str| {
                let _ = app.emit("step", step);
            };
            if preview {
                let file = tempfile::Builder::new()
                    .suffix(".mp4")
                    .tempfile_in(folder)
                    .map_err(err)?;
                encode(clip, &edit, true, None, file.path(), &state.stop, &progress)?;
                app.asset_protocol_scope()
                    .allow_file(file.path())
                    .map_err(err)?;
                let path = file.path().to_owned();
                if let Some(previous) = clip.preview.replace(file) {
                    let _ = app.asset_protocol_scope().forbid_file(previous.path());
                }
                return Ok(Some(path));
            }
            let stem = clip.source.path.file_stem().unwrap().to_string_lossy();
            let Some(path) = output_dialog(&app)?
                .set_title("Export a new MP4")
                .add_filter("MP4", &["mp4"])
                .set_file_name(export_name(&output_dir()?, &stem, clip.montage.is_some()))
                .save_file()
            else {
                return Ok(None);
            };
            export(clip, &edit, &path, &state.stop, &progress)?;
            shelf::remember(&state,&path);
            Ok(Some(path))
        })
    })
    .await
    .map_err(err)?
}

#[cfg(test)]
mod tests {
    use super::*;
    fn sample_edit() -> Edit {
        Edit {
            design: None, transcript: None, manual_only: false,
            masks:vec![],
            threshold: -36,
            gap: 15,
            padding: 4,
            cuts: vec![Span { start: 60, end: 90 }],
            protected: vec![Span { start: 30, end: 60 }],
            kept: vec![],
            manual: vec![],
            inserts: vec![],
            hidden: vec![],
        }
    }
    #[test]
    fn prior_sample_project_reopens_only_with_the_correct_source() {
        let temp = TempDir::new_in(cache().unwrap()).unwrap();
        let path = temp.path().join("Original edits.hncut");
        let mut project = Project {
            version: 1,
            source: Source::read(&example()).unwrap(),
            edit: sample_edit(),
            frames: 395,
            montage: None,
        };
        project.source.path = workspace().join("Tools/HeyNerdStudio/examples/Last ride.mp4");
        fs::write(&path, serde_json::to_vec(&project).unwrap()).unwrap();
        let restored = Project::load(&path).unwrap();
        assert_eq!(restored.source.path, example());
        assert_eq!(restored.edit.cuts[0].start, 60);
        project.source.modified += 1;
        fs::write(&path, serde_json::to_vec(&project).unwrap()).unwrap();
        assert!(Project::load(&path).is_err());
    }

    #[test]
    fn rejects_overlapping_and_invalid_cuts() {
        let mut e = sample_edit();
        assert_eq!(e.check(120).unwrap(), 90);
        e.cuts[0].start = 59;
        assert!(e.check(120).is_err());
        e.cuts[0].start = 70;
        e.cuts[0].end = 121;
        assert!(e.check(120).is_err());
        for cuts in [
            vec![Span{start:10,end:10}],
            vec![Span{start:90,end:85}],
            vec![Span{start:0,end:120}],
            vec![Span{start:20,end:35},Span{start:34,end:38}],
            vec![Span{start:61,end:68},Span{start:20,end:24}],
        ] {
            let invalid=Edit{cuts,protected:vec![],..sample_edit()};
            assert!(invalid.check(120).is_err());
        }
        let bad_kept=Edit{kept:vec![Span{start:85,end:90}],..sample_edit()};
        assert!(bad_kept.check(120).is_err());
        assert!(Edit{gap:0,..sample_edit()}.check(120).is_err());
        assert!(Edit{threshold:12,..sample_edit()}.check(120).is_err());
        assert!(Edit{padding:16,..sample_edit()}.check(120).is_err());
        assert!(Source::read(Path::new("relative.mp4")).is_err());
        assert!(Source::read(Path::new(r"\\server\folder\clip.mp4")).is_err());
        assert!(output_folder(&workspace().join("NAH RAW").join("test.mp4"),"mp4").is_err());
    }

    #[test]
    fn export_suggests_the_next_available_name() {
        let dir = TempDir::new_in(cache().unwrap()).unwrap();
        for name in ["take - Edited.mp4","take - Edited (2).mp4","take - Edited (3).mp4"] {
            assert_eq!(export_name(dir.path(), "take", false), name);
            File::create_new(dir.path().join(name)).unwrap();
        }
    }

    #[test]
    fn no_audio_portrait_and_changed_project_source(){
        let work=TempDir::new_in(cache().unwrap()).unwrap();
        let source=work.path().join("portrait test 💡.mov");
        let status=Command::new("ffmpeg").args(["-v","error","-f","lavfi","-i",
            "testsrc2=size=180x320:rate=24:duration=2","-an","-c:v","libx264"])
            .arg(&source).status().unwrap();
        assert!(status.success());
        let stop=AtomicBool::new(false);
        let clip=prepare(source.clone(),&stop,&|_|{}).unwrap();
        assert!(!clip.info.audio);
        assert_eq!(clip.info.frames,60);
        assert_eq!((clip.info.width,clip.info.height),(180,320));
        assert_eq!(clip.info.peaks,vec![0.;60]);
        assert!(clip.info.strip.as_ref().unwrap().is_file());
        assert!(clip.info.poster.as_ref().unwrap().is_file());
        let range=Span{start:14,end:29};
        let edit=Edit{cuts:vec![range],manual:vec![range],..sample_edit()};
        let result=work.path().join("silent cut.mp4");
        export(&clip,&edit,&result,&stop,&|_|{}).unwrap();
        let info=probe(&result).unwrap();
        assert_eq!(info["streams"].as_array().unwrap().len(),1);
        assert_eq!(info["streams"][0]["nb_frames"],"45");
        let project=work.path().join("portrait.hncut");
        write_project(&clip,edit.clone(),&project).unwrap();
        assert!(Project::load(&project).is_ok());
        fs::write(&source,b"simulated change to a disposable test file").unwrap();
        assert!(Project::load(&project).is_err());
        let bad_result=work.path().join("changed.mp4");
        assert!(export(&clip,&edit,&bad_result,&stop,&|_|{}).is_err());
        assert!(!bad_result.exists());
    }

    #[test]
    fn cancellation_discards_partial_output_and_releases_the_job(){
        let studio=EditorState::default();
        let clip=prepare(example(),&studio.stop,&|_|{}).unwrap();
        let out=clip.dir.path().join("cancelled.mp4");
        let edit=sample_edit();
        let result=studio.job(||export(&clip,&edit,&out,&studio.stop,&|message|{
            if message.ends_with('%') {studio.stop.store(true,Ordering::SeqCst);}
        }));
        assert_eq!(result.unwrap_err(),CANCELLED);
        assert!(!out.exists());
        assert!(studio.job(||{
            assert!(!studio.stop.load(Ordering::SeqCst));
            assert!(studio.job(||Ok(())).is_err());
            Ok(())
        }).is_ok());
    }

    #[test]
    fn example_proxy_tracks_the_video_clock_and_three_pauses(){
        let clip=prepare(example(),&AtomicBool::new(false),&|_|{}).unwrap();
        let data=probe(&clip.info.proxy).unwrap();
        let seconds=data["format"]["duration"].as_str().unwrap().parse::<f64>().unwrap();
        assert!((seconds*RATE as f64-clip.info.frames as f64).abs()<1.);
        let quiet=clip.info.peaks.split(|&peak|peak >= 10f32.powf(-36./20.)).filter(|s|s.len()>=15).count();
        assert_eq!(quiet,3);
    }

    #[test]
    fn video_sets_the_clock_when_audio_is_short_or_long() {
        let work = TempDir::new_in(cache().unwrap()).unwrap();
        let stop = AtomicBool::new(false);
        for (extension, audio_length) in [("mp4", "0.2"), ("mkv", "1.5")] {
            let file = work.path().join(format!("unequal.{extension}"));
            let status = Command::new("ffmpeg").args([
                "-v","error","-f","lavfi","-i","testsrc2=size=160x90:rate=30:duration=0.5",
                "-f","lavfi","-i",&format!("sine=duration={audio_length}:sample_rate=48000"),
                "-c:v","libx264","-c:a","aac"
            ]).arg(&file).status().unwrap();
            assert!(status.success());
            let clip = prepare(file, &stop, &|_|{}).unwrap();
            assert_eq!(clip.info.frames,15);
            let edit = Edit {
                cuts:vec![Span{start:5,end:9}],
                protected:vec![],
                ..sample_edit()
            };
            let out = work.path().join(format!("trim-{extension}.mp4"));
            export(&clip,&edit,&out,&stop,&|_|{}).unwrap();
            for (path, frames) in [(&clip.info.proxy,15.),(&out,11.)] {
                let data = probe(path).unwrap();
                let seconds = data["format"]["duration"].as_str().unwrap().parse::<f64>().unwrap();
                assert!((seconds * RATE as f64 - frames).abs() <= 1., "{path:?}: {seconds}s");
            }
        }
    }

    #[test]
    fn project_roundtrip_and_export() {
        let work = TempDir::new_in(cache().unwrap()).unwrap();
        let src = work.path().join("test clip.mp4");
        let status=Command::new("ffmpeg").args(["-v","error","-f","lavfi","-i",
            "color=black:size=320x180:rate=30:d=4,drawbox=c=blue:t=fill:enable='between(t,1,1.99)',drawbox=c=red:t=fill:enable='between(t,2,2.99)'",
            "-f","lavfi","-i","sine=frequency=440:sample_rate=48000:duration=4,volume=0:enable='lt(t,1)+gte(t,3)'","-c:v","libx264","-c:a","aac"]).arg(&src).status().unwrap();
        assert!(status.success());
        let before = fs::read(&src).unwrap();
        let stop = AtomicBool::new(false);
        let clip = prepare(src.clone(), &stop, &|_| {}).unwrap();
        assert!(clip.info.audio);
        assert_eq!(clip.info.frames, 120);
        let file = work.path().join("demo.hncut");
        write_project(&clip, sample_edit(), &file).unwrap();
        drop(clip);
        let reopened = prepare(file, &stop, &|_| {}).unwrap();
        for preview in [true, false] {
            let dest = work.path().join(format!("cut-{preview}.mp4"));
            let edit = reopened.info.edit.as_ref().unwrap();
            if preview {
                encode(&reopened, edit, true, None, &dest, &stop, &|_| {}).unwrap();
            } else {
                export(&reopened, edit, &dest, &stop, &|_| {}).unwrap();
                assert!(export(&reopened, edit, &dest, &stop, &|_| {}).is_err());
                assert!(export(&reopened, edit, &src, &stop, &|_| {}).is_err());
            }
            let out = probe(&dest).unwrap();
            assert_eq!(out["streams"][0]["nb_frames"], "90");
            assert!(
                (out["streams"][1]["duration"]
                    .as_str()
                    .unwrap()
                    .parse::<f64>()
                    .unwrap()
                    - 3.)
                    .abs()
                    < 1. / 30.
            );
            let pixels = Command::new("ffmpeg")
                .args(["-v", "error", "-i"])
                .arg(&dest)
                .args(["-vf", "scale=1:1,format=rgb24", "-f", "rawvideo", "-"])
                .output()
                .unwrap();
            assert_eq!(pixels.stdout.len(), 90 * 3);
            for (idx, pixel) in pixels.stdout.as_chunks::<3>().0.iter().enumerate() {
                assert!(pixel[0] < 60, "red cut frame survived");
                assert_eq!(
                    pixel[2] > 180,
                    (30..60).contains(&idx),
                    "blue protected frame {idx}"
                );
            }
            let audio = command("ffmpeg")
                .arg("-i").arg(&dest)
                .args(["-vn", "-f", "s16le", "-ar", "48000", "-ac", "1", "-"])
                .output().unwrap();
            assert!(audio.status.success());
            let block = 1600 * 2;
            assert!(audio.stdout.len().abs_diff(90 * block) <= block);
            for (frame, samples) in audio.stdout.chunks_exact(block).take(90).enumerate() {
                if matches!(frame, 29 | 30 | 59 | 60) { continue; }
                let peak = samples.as_chunks::<2>().0.iter()
                    .map(|&pair| i16::from_le_bytes(pair).unsigned_abs()).max().unwrap();
                assert_eq!(peak > 600, (30..60).contains(&frame), "audio at frame {frame}");
            }
        }
        assert_eq!(fs::read(src).unwrap(), before);
    }
}
