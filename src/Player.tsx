import { useEffect, useImperativeHandle, useMemo, useRef, useState, type Ref } from 'react'
import { convertFileSrc } from '@tauri-apps/api/core'
import {
  ChevronFirst, ChevronLast, Maximize, Minimize, Pause, Play, StepBack, StepForward, Volume2, VolumeX,
} from 'lucide-react'
import { FPS, clamp, clock, duration, hasRender, toEdited, toSource, type Clip, type Edit, type Span } from './edit'

export type PlayerControls = {
  release: () => void
  pause: () => void
  toggle: () => void
  step: (delta: number) => void
  original: (frame: number) => void
  scrub: (frame: number) => void
  result: () => Promise<boolean>
  preview: (span?: Span) => void
}

type Props = {
  ref: Ref<PlayerControls>
  clip: Clip
  edit: Edit
  firstPreview: string | null
  setFrame: (value: number) => void
  render: () => Promise<string | undefined>
  fail: (message: string) => void
}

export function Player({ref, clip, edit, firstPreview, setFrame, render, fail}: Props) {
  const video = useRef<HTMLVideoElement>(null)
  const monitor = useRef<HTMLDivElement>(null)
  // Protection can suppress a nearby transition without changing any cuts.
  const renderKey = useMemo(() => JSON.stringify([edit.cuts, edit.inserts, edit.protected,edit.masks,edit.design,edit.transcript?.burn?edit.transcript:null]), [edit])
  const [originalPreview] = useState(() => firstPreview ? {key: renderKey, path:firstPreview} : null)
  const lastRender = useRef(originalPreview)
  const [edited, setEdited] = useState(firstPreview !== null)
  const [playing, setPlaying] = useState(false)
  const [volume, setVolume] = useState(.7)
  const [large, setLarge] = useState(false)
  const [position, setPosition] = useState(0)
  const stopAt = useRef<number | null>(null)
  const pending = useRef<{ start: number; play: boolean } | null>(null)
  const editedFrames = clip.frames - duration(edit.cuts)
  const total = edited ? editedFrames : clip.frames
  const [width, height] = edited && edit.design ? ({'9:16':[1080,1920],'4:5':[1080,1350],'1:1':[1080,1080],'16:9':[1920,1080]})[edit.design.ratio] :
    edited && clip.montage?.size ? clip.montage.size : [clip.width, clip.height]
  const audible = clip.audio || (edited && !!edit.design?.audio)
  const file = edited && lastRender.current ? lastRender.current.path : clip.proxy
  const url = convertFileSrc(file)

  function play() {
    const media = video.current!
    media.play().catch(e => {
      if (e.name !== 'AbortError') fail(`Playback failed: ${e.message}`)
    })
  }
  function toggle() {
    const media = video.current!
    if (!media.paused) return media.pause()
    if (media.ended || media.currentTime >= (total - 1) / FPS) media.currentTime = 0
    stopAt.current = null
    play()
  }
  function seek(index: number, mode: boolean) {
    const frame = clamp(index, (mode ? editedFrames : clip.frames) - 1)
    video.current!.currentTime = frame / FPS
    setPosition(frame)
    setFrame(mode ? toSource(frame, edit.cuts) : frame)
  }
  function step(delta: number) {
    video.current!.pause()
    stopAt.current = null
    seek(position + delta, edited)
  }
  function show(mode: boolean, start: number, autoPlay = false, stop: number | null = null) {
    const media = video.current!
    media.pause()
    stopAt.current = stop
    setEdited(mode)
    const path = mode && lastRender.current ? lastRender.current.path : clip.proxy
    if (media.src !== convertFileSrc(path) || media.readyState < 1) {
      pending.current = { start, play: autoPlay }
    } else {
      pending.current = null
      seek(start, mode)
      if (autoPlay) play()
    }
  }
  function loaded() {
    const job = pending.current
    pending.current = null
    seek(job?.start ?? 0, edited)
    if (job?.play) play()
  }
  async function preview(span?: Span, fromCursor = false) {
    video.current!.pause()
    const key = renderKey
    if (!hasRender(edit, clip.montage)) lastRender.current = null
    else if (lastRender.current?.key !== key) {
      const path = await render()
      if (!path || !video.current) return false
      lastRender.current = {key, path}
    }
    if (span) {
      const start = Math.max(0, toEdited(span.start, edit.cuts) - FPS)
      const end = Math.min(editedFrames, toEdited(span.end, edit.cuts) + FPS)
      show(true, start, true, end)
    } else {
      show(true, fromCursor ? (edited ? position : toEdited(position, edit.cuts)) : 0, !fromCursor)
    }
    return true
  }
  function release(){
    const media=video.current
    if(!media)return
    pending.current=null
    media.pause()
    media.removeAttribute('poster')
    media.removeAttribute('src')
    media.load()
  }
  useImperativeHandle(ref, () => ({
    release,
    pause: () => video.current?.pause(), toggle, step,
    original: frame => show(false, frame), preview,
    scrub: frame => show(edited, edited ? toEdited(frame, edit.cuts) : frame),
    result: () => preview(undefined, true),
  }))
  useEffect(() => {
    if (!playing) return
    const media = video.current!
    let animation = 0
    let previous = -1
    function tick() {
      const frame = Math.min(total - 1, Math.floor(media.currentTime * FPS + .001))
      if (media.currentTime * FPS >= (stopAt.current ?? total)) {
        media.pause()
        stopAt.current = null
      }
      if (frame !== previous) {
        setPosition(frame)
        setFrame(edited ? toSource(frame, edit.cuts) : frame)
        previous = frame
      }
      if (!media.paused) animation = requestAnimationFrame(tick)
    }
    animation = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(animation)
  }, [playing, edited, total, edit, setFrame])
  useEffect(() => { video.current!.volume = volume }, [volume])
  useEffect(() => {
    const listener = () => setLarge(!!document.fullscreenElement)
    document.addEventListener('fullscreenchange', listener)
    return () => document.removeEventListener('fullscreenchange', listener)
  }, [])
  async function expand() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen()
      else await monitor.current!.requestFullscreen()
    } catch { fail('This window could not enter fullscreen. Maximize the app window to enlarge the preview.') }
  }
  return <section className="monitor" ref={monitor} aria-label="Video monitor">
    <div className="monitor-bar">
      <div className="modes" role="group" aria-label="Monitor view">
        <button type="button" aria-pressed={!edited}
          onClick={() => { if (edited) show(false, toSource(position, edit.cuts)) }}>Original</button>
        <button type="button" aria-pressed={edited} onClick={() => { if (!edited) void preview(undefined, true) }}>Edited</button>
      </div>
      <span className="video-spec">{width} × {height}<span className="divider" />30 fps</span>
    </div>
    <div className="picture" data-portrait={height>width}>
      <video aria-label={edited ? 'Edited video' : 'Original video'} ref={video} src={url} preload="auto" playsInline
        poster={clip.poster && !edit.masks?.length && !position && (!edited || (!clip.montage && edit.cuts[0]?.start !== 0)) ? convertFileSrc(clip.poster) : undefined}
        disablePictureInPicture onClick={toggle} onLoadedMetadata={loaded}
        onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)}
        onEnded={() => { setPosition(total - 1); setFrame(edited ? toSource(total - 1, edit.cuts) : total - 1) }}
        onError={() => fail('WebView2 could not play the preview. Reopen the video and try again.')} />
    </div>
    <input className="seekbar" type="range" aria-label="Preview position" min="0" max={total-1}
      value={position} onChange={event=>step(event.currentTarget.valueAsNumber-position)} />
    <div className="transport">
      <div className="time"><strong>{clock(position)}</strong><span>/</span>{clock(total)}</div>
      <div className="playback">
        <button type="button" title="Go to start (Home)" aria-label="Go to start" onClick={() => step(-total)}><ChevronFirst /></button>
        <button type="button" title="Previous frame (Left)" aria-label="Previous frame" onClick={() => step(-1)}><StepBack /></button>
        <button type="button" className="play" title="Play or pause (Space)" aria-label={playing ? 'Pause' : 'Play'} onClick={toggle}>
          {playing ? <Pause /> : <Play />}
        </button>
        <button type="button" title="Next frame (Right)" aria-label="Next frame" onClick={() => step(1)}><StepForward /></button>
        <button type="button" title="Go to end (End)" aria-label="Go to end" onClick={() => step(total)}><ChevronLast /></button>
      </div>
      <div className="sound">
        <button type="button" title={audible ? 'Toggle preview sound' : 'No audio track'} disabled={!audible}
          aria-label={volume > 0 ? 'Mute preview' : 'Unmute preview'} onClick={() => setVolume(volume > 0 ? 0 : .7)}>
          {volume > 0 && audible ? <Volume2 /> : <VolumeX />}
        </button>
        <input type="range" aria-label="Preview volume" min="0" max="1" step=".01" value={volume} disabled={!audible}
          onChange={e => setVolume(e.currentTarget.valueAsNumber)} />
        <button type="button" title="Toggle fullscreen" aria-label="Toggle fullscreen" onClick={expand}>
          {large ? <Minimize /> : <Maximize />}
        </button>
      </div>
    </div>
  </section>
}
