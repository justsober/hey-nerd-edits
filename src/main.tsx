import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { invoke, isTauri } from '@tauri-apps/api/core'
import { listen, TauriEvent } from '@tauri-apps/api/event'
import { getCurrentWindow } from '@tauri-apps/api/window'
import {
  ArrowUpFromLine, Check, CircleAlert, FolderOpen, LoaderCircle, Redo2, SlidersHorizontal,
  ChevronDown, Film,
  Save, Undo2, X,
} from 'lucide-react'
import {
  advance, arrange, seconds, decide, duration, hasRender, initial, overlaps, presets, rows,
  type Action, type AutoOptions, type Clip, type Edit, type History, type Recipe, type ScanMode, type ScanReport, type Span,
} from './edit'
import { Inspector } from './Inspector'
import { Brain, Create, Home, Ideas, Modal, Planner, Sidebar, emptyDesk, type DeskData, type Mode, type Plan, type Planning, type Room } from './Desk'
import { Setup } from './Home'
import { addFiles, type Tray } from './tray'
import { Player, type PlayerControls } from './Player'
import { Timeline } from './Timeline'

import './studio.css'
import './home.css'
import './styles/editorial.css'
import './styles/channel.css'
import './styles/tools.css'
import './styles/desk.css'
import { Finish } from './Finish'
import { Slides } from './Slides'
import { Hooks,Scripts,type Seed } from './Writing'
import { Business,Calendar,Insights,Weekly } from './Planning'
import { uid } from './library'
import { pendingDraft } from './drafts'
import { CutTools,type Purpose } from './CutTools'
import { Preferences,usePreferences } from './Preferences'
import { isVideo,isProject } from './tray'
import { Meme } from './Meme'
import type { Format } from './Channel'

type Source = 'file' | 'example' | 'project' | 'auto'
type Document = { clip: Clip; history: History; saved: string; firstPreview: string | null }
type Next = {input:Source; recipe?:Recipe; options?:AutoOptions; files?:string[]; purpose?:Purpose;enter?:'Design'|'Trials'} | 'close' | 'home'
const desktop = isTauri()
const shortcuts = [
  ['Open video or project', 'Ctrl + O'], ['Save project', 'Ctrl + S'], ['Export MP4', 'Ctrl + E'],
  ['Undo / redo', 'Ctrl + Z / Y'], ['Play / pause', 'Space'], ['Step one frame', '← / →'],
  ['Start / end', 'Home / End'], ['Mark selection start / end', 'I / O'],
  ['Cut / protect selection', 'X / P'], ['Clear selection', 'Esc'],
  ['Open Settings', 'Ctrl + ,'], ['Zoom app in / out', 'Ctrl + plus / minus'], ['Reset app scale', 'Ctrl + 0'],
  ['Find a tool','Ctrl + K'],
]

function JobStatus({label,cancel}:{label:string;cancel?:()=>void}){
  // Windows file pickers can stay open for minutes. Start the job clock
  // only after a file has been selected and the engine reports its first step.
  if (/^(Choose |Choosing )/.test(label)) {
    return <div role="status" className="notice working job-status"><div>
      <strong>{label}</strong><small>Waiting for the file dialog</small>
    </div></div>
  }
  return <JobTimer label={label} cancel={cancel}/>
}

function JobTimer({label,cancel}:{label:string;cancel?:()=>void}){
  const stage=label.replace(/\s+(?:· )?\d+(?:%|\/\d+)$/,'')
  const [since]=useState(()=>performance.now())
  const [stageStart,startStage]=useState(since)
  const [elapsed,set]=useState(0)
  useEffect(()=>{startStage(performance.now())},[stage])
  useEffect(()=>{const timer=setInterval(()=>set(performance.now()-since),1000);return ()=>clearInterval(timer)},[since])
  const percent=label.match(/(\d+)%$/)
  const parts=label.match(/(\d+)\/(\d+)$/)
  const done=percent?+percent[1]:parts?Math.round(+parts[1]/+parts[2]*100):undefined
  return <div className="notice working job-status" role="status">
    <LoaderCircle/><div><strong>{label}</strong><progress aria-label={stage} max="100" value={done}/>
      <small>{Math.max(0,Math.floor((since+elapsed-stageStart)/1000))}s this step · {Math.floor(elapsed/1000)}s total</small></div>
    {cancel&&<button onClick={cancel}>Cancel</button>}
  </div>
}

function App() {
  const prefs=usePreferences()
  const [doc, setDoc] = useState<Document | null>(null)
  const [preset, setPreset] = useState<keyof typeof presets>('Balanced')
  const [room,setRoom]=useState<Room>('Home')
  const [desk,setDesk]=useState<DeskData>(emptyDesk)
  const [loaded,setLoaded]=useState(!desktop)
  const [writing,setWriting]=useState(false)
  const [planning,setPlanning]=useState<Planning>()
  const [designPending,setDesignPending]=useState(false)
  const [slidesPending,setSlidesPending]=useState(false)
  const [seed,startScript]=useState<Seed>()
  const [slideSeed,startSlides]=useState<Seed>()
  const [chosenDeck,showDeck]=useState<{id:string;load:string}>()
  const [scriptPending,setScriptPending]=useState(false)
  const [mode,setMode]=useState<Mode>('Talking video')
  const [format,setFormat]=useState<Format>('Talking head')
  const [key,setKey]=useState('')
  const keys={key,setKey}
  const [incoming,setIncoming]=useState<string[]>()
  const [scanMode,setScanMode]=useState<ScanMode>('quick')
  const [selectedStyle,selectStyle]=useState<ScanReport>()
  function reuse(path:string){setIncoming([path]);go('Meme')}
  async function match(path:string,destination:Room='Footage'){
    const result=await task('Reading reference style',()=>invoke<ScanReport>('use_reference',{path,mode:destination==='Reverse'?scanMode:'quick'}))
    if(result){
      selectStyle(result);go(destination)
      setNotice('Review the reference settings before starting your edit.')
    }
  }
  const [tray,setTray]=useState<Tray>({main:'',visuals:[]})
  const [tools,setTools]=useState(false)
  const scroll=useRef<HTMLDivElement>(null)
  const go=(to:Room)=>{
    if(to!=='Editor') player.current?.pause()
    setRoom(to);setTools(false)
    scroll.current?.scrollTo({top:0,left:0})
  }
  const plan:Plan=(focus='topic',kind=format,topic='',idea,script='')=>{
    player.current?.pause()
    setPlanning({focus,value:idea??{id:crypto.randomUUID(),format:kind,topic,script,hooks:'',angle:'',date:''}})
  }
  function chooseMode(next:Mode) {
    if(next==='Carousel'||next==='Trial reels')return go(next==='Carousel'?'Slides':'Trials')
    setMode(next);go('Footage')
  }
  function stage(files:string[],role:'video'|'visuals'|'media'='media'){
    try{
      setTray(addFiles(tray,files,role))
      go('Footage')
    }catch(e){fail(e instanceof Error?e.message:String(e))}
  }
  useEffect(()=>{
    if(desktop) invoke<DeskData>('load_desk').then(data=>{
      setDesk(data);setLoaded(true)
    }).catch(e=>fail('Could not load your desk. '+String(e)))
  },[])
  async function writeDesk(update:DeskData){
    if(!loaded||writing)return false
    setWriting(true)
    try{
      const revision=desktop?await invoke<number>('save_desk',{desk:update}):update.revision+1
      setDesk({...update,revision})
      setPlanning(undefined)
      setNotice(desktop?'Saved on this computer.':'Preview only. Open the Windows app to save.')
      return true
    }catch(e){fail(String(e));return false}
    finally{setWriting(false)}
  }
  async function reloadDesk(){
    const latest=await task('Loading the latest desk',()=>invoke<DeskData>('load_desk'))
    if(latest){
      setDesk(latest)
      setNotice('Latest desk loaded. Review the draft before saving again.')
    }
  }
  const [reviewing, setReviewing] = useState(false)
  const [frame, setFrame] = useState(0)
  const [selection, setSelection] = useState<Span | null>(null)
  const [help, setHelp] = useState(false)
  const [error, fail] = useState('')
  const [notice, setNotice] = useState('')
  const [next, setNext] = useState<Next | null>(null)
  const [busy, setBusy] = useState('')
  const [dragging, setDragging] = useState(false)
  const [cancellable, setCancellable] = useState(false)
  const job = useRef(false)
  const player = useRef<PlayerControls>(null)
  const clip = doc?.clip
  const edit = doc?.history.current
  const dirty = useMemo(() => doc && JSON.stringify(doc.history.current) !== doc.saved, [doc])
  const regions = useMemo(() => edit ? rows(edit) : [], [edit])

  async function task<T>(label: string, action: () => Promise<T>): Promise<T | undefined> {
    if (job.current) return
    job.current = true
    player.current?.pause()
    setCancellable(false)
    setBusy(label)
    setNotice('')
    fail('')
    try {
      return await action()
    } catch (reason) {
      if (String(reason) !== 'Cancelled.') fail(String(reason))
    } finally {
      setBusy('')
      job.current = false
    }
  }

  async function open({input,recipe,options,files,purpose,enter}:Exclude<Next,string>) {
    const result = await task(input === 'auto' ? 'Preparing your footage' : 'Opening file',
      () => invoke<Clip | null>('open_clip', {input, files:files??null, recipe:recipe ?? null, options:options ?? null}))
    if (!result) return
    player.current?.release()
    const manual=purpose==='Cut'||purpose==='Erase'||purpose==='Captions'
    const current = result.edit ?? arrange(result, manual?{...initial([],presets[preset]),manual_only:true}:initial(result.peaks, presets[preset]))
    let firstPreview: string | null = result.proxy
    if (current.cuts.length > 3000) {
      firstPreview = null
      fail('Too many cuts. Increase the minimum pause in Cut settings before exporting.')
    } else if (hasRender(current, result.montage)) {
      firstPreview = await task('Making your cut', () => invoke<string>('render', {
        id:result.id, edit: current, preview:true,
      })) ?? null
    }
    const saved = result.montage && !result.edit ? '' : JSON.stringify(current)
    setDoc({clip: result, history: {current, past:[], future:[]}, saved, firstPreview})
    if (result.montage && firstPreview) {
      const {assets, options, available, speech, captioned} = result.montage
      const skipped = assets.length - (current.inserts?.length ?? 0) - (current.hidden?.length ?? 0)
      const notes: string[] = []
      if (speech === 'unavailable') notes.push('Local speech recognition was unavailable.')
      else if (options?.captions && !captioned) notes.push('No speech was detected for captions.')
      if (options?.vision && available?.ocr === false) notes.push('English text recognition was unavailable.')
      if ((options?.vision || options?.framing) && available?.faces === false) notes.push('Face detection was unavailable.')
      if (skipped) notes.push(`${skipped} visual${skipped === 1 ? '' : 's'} left out. Check Pro Timeline for details.`)
      if (notes.length) setNotice(notes.join(' '))
    }
    const reviewPreset=purpose==='Trim' && !!result.edit
    setReviewing(!enter&&(purpose==='Cut'||purpose==='Trim'))
    setDesignPending(false)
    go(enter??(purpose==='Erase'||purpose==='Captions'?purpose:reviewPreset?'Trim':'Editor'))
    setFrame(0)
    setSelection(null)
  }
  async function save() {
    if (!clip || !edit) return false
    if(designPending){go('Design');setNotice('Apply your design or revert the draft before saving the project.');return false}
    const path = await task('Saving project', () => invoke<string | null>('save_project', {id:clip.id, edit}))
    if (!path) return false
    setDoc(prev => prev && {...prev, saved: JSON.stringify(edit)})
    setNotice(`Project saved: ${path}`)
    return true
  }
  async function render(preview: boolean) {
    if (!clip || !edit) return
    if(designPending&&!preview){go('Design');setNotice('Apply your design or revert the draft before exporting.');return}
    const path = await task(preview ? 'Building edited preview' : 'Choose a new MP4 filename',
      () => invoke<string | null>('render', {id:clip.id, edit, preview}))
    if (!path) return
    if (!preview) setNotice(`Exported: ${path}`)
    return path
  }
  function proceed(action: Next) {
    if (action === 'close') getCurrentWindow().destroy().catch(reason => fail(String(reason)))
    else if (action === 'home') {
      // Detach the player before revoking access to its temporary MP4.
      player.current?.release()
      go('Home')
      setDoc(null)
      setSelection(null)
      setNotice('')
      setReviewing(false)
      void task('Closing project', () => invoke('close_clip'))
    }
    else void open(action)
  }
  function begin(input:Source, recipe?:Recipe, options?:AutoOptions, files?:string[]){
    request({input,recipe,options,files})
  }
  function request(action: Next) {
    if (job.current || next || writing) return
    const draft=pendingDraft(action==='close')
    if(draft){
      go(draft)
      setNotice(draft==='Trials'?'Save or discard your opening lines before closing this recording.':'Save or discard the draft here before closing Edits.')
      return
    }
    if(designPending){go('Design');setNotice('Apply the current design or revert the draft before closing this edit.');return}
    if(scriptPending&&action==='close'){go('Scripts');setNotice('Save your script work or discard it before closing Edits.');return}
    if(slidesPending&&action==='close'){go('Slides');setNotice('Save or discard carousel changes before closing Edits.');return}
    setHelp(false)
    player.current?.pause()
    if (dirty) setNext(action)
    else proceed(action)
  }
  async function confirm(action: Next, saveFirst: boolean) {
    setNext(null)
    if (!saveFirst || await save()) proceed(action)
  }
  function change(value: Edit | 'undo' | 'redo') {
    if (!doc || job.current) return
    const history = advance(doc.history, typeof value === 'string' ? value : arrange(doc.clip, value))
    if (doc.history === history) return
    if (duration(history.current.cuts) >= doc.clip.frames) {
      fail('Keep at least one frame. Make a smaller selection or keep another pause.')
      return
    }
    if (history.current.cuts.length > 3000) {
      fail('Increase the minimum pause in Cut settings to stay under 3,000 cuts.')
      return
    }
    player.current?.original(frame)
    setDoc({...doc, history})
    setSelection(null)
    setNotice('')
  }
  function choose(action: Action, span: Span) {
    if (!clip || !edit) return
    if ((action === 'cut' || action === 'manual') && edit.protected.some(p => overlaps(p, span))) {
      fail('Your selection includes a protected moment. Shorten the selection or remove its protection first.')
      return
    }
    change(decide(clip.peaks, edit, action, span))
  }
  function seek(at: number) { player.current?.original(at) }
  function startReview() {
    player.current?.original(frame)
    setReviewing(true)
  }
  async function finishReview() {
    if (await player.current?.result()) {
      setSelection(null)
      setReviewing(false)
    }
  }
  function review(span?: Span, select = true) {
    setSelection(select && span ? span : null)
    player.current?.preview(span)
  }
  const keydown = useEffectEvent((event: KeyboardEvent) => {
    if (job.current || next || help || error || planning || event.altKey || event.defaultPrevented || document.querySelector('dialog[open]')) return
    if(event.target instanceof HTMLTextAreaElement)return
    const input = event.target instanceof HTMLInputElement
    if ((input && ['text','search','password','url','email'].includes(event.target.type)) || event.target instanceof HTMLSelectElement) return
    const key = event.key.toLowerCase()
    const ctrl = event.ctrlKey || event.metaKey
    if (ctrl) {
      if(key===',')go('Settings')
      else if (key === 'o') {
        if(room==='Design'||room==='Trials')request({input:'file',purpose:'Cut',enter:room})
        else request({input:'file',purpose:room==='Cut'||room==='Trim'||room==='Erase'||room==='Captions'?room:undefined})
      }
      else if ((room!=='Editor'&&room!=='Erase'&&room!=='Captions')||!clip) return
      else if (key === 's') void save()
      else if (key === 'e') void render(false)
      else if (key === 'z' && !input) change(event.shiftKey ? 'redo' : 'undo')
      else if (key === 'y' && !input) change('redo')
      else return
    } else {
      if ((room!=='Editor'||!clip) && key!=='?') return
      if (input || (key === ' ' && event.target instanceof HTMLButtonElement && event.target.matches(':focus-visible'))) return
      switch (key) {
        case ' ': if (!event.repeat) player.current?.toggle(); break
        case 'arrowleft': player.current?.step(-1); break
        case 'arrowright': player.current?.step(1); break
        case 'home': player.current?.step(-Infinity); break
        case 'end': player.current?.step(Infinity); break
        case 'i': if (reviewing) setSelection({start:frame, end: frame + 1}); break
        case 'o': if (reviewing) setSelection({start: Math.min(selection?.start ?? 0, frame), end: frame + 1}); break
        case 'x': if (reviewing && selection) choose('manual',selection); break
        case 'p': if (reviewing && selection) choose('protect',selection); break
        case 'escape': setSelection(null); return
        case '?': player.current?.pause(); setHelp(true); break
        default: return
      }
    }
    event.preventDefault()
  })
  const dropped = useEffectEvent((files:string[])=>{
    setDragging(false)
    if(document.querySelector('dialog[open]'))return
    if(room==='Reverse'){
      if(files.length!==1||!isVideo(files[0]))return fail('Drop one reference video.')
      void match(files[0],'Reverse');return
    }
    if((room==='Design'||room==='Trials')&&!clip){
      if(files.length!==1||(!isVideo(files[0])&&!isProject(files[0])))return fail('Drop a single recording or project.')
      request({input:'auto',files,purpose:'Cut',enter:room});return
    }
    if(room==='Cut'||room==='Trim'||room==='Erase'||room==='Captions'){
      if(files.length!==1||(!isVideo(files[0])&&!isProject(files[0])))return fail('Drop one video or a saved project.')
      request({input:'auto',files,purpose:room});return
    }
    if(room==='Meme'){
      if(busy)return
      if(files.length<1||files.length>2||files.some(p=>!/\.(mp4|mov|m4v|mkv|avi|webm|png|jpe?g|webp)$/i.test(p)))return fail('Drop one photo or clip, or your reaction and a reference together.')
      setIncoming(files);return
    }
    stage(files)
  })
  const close = useEffectEvent(() => {
    if(document.querySelector('dialog[open]'))return
    if(job.current){setNotice('Finish or cancel the current job before closing.');return}
    request('close')
  })
  useEffect(() => {
    if (!desktop) return
    const subscriptions = [
      listen<string>('step', e => {
        if (job.current) { setBusy(e.payload); setCancellable(true) }
      }),
      listen<string[]>('edits-drop', e=>dropped(e.payload)),
      listen(TauriEvent.DRAG_ENTER, () => setDragging(true)),
      listen(TauriEvent.DRAG_LEAVE, () => setDragging(false)),
      getCurrentWindow().onCloseRequested(event => { event.preventDefault(); close() }),
    ]
    window.addEventListener('keydown', keydown)
    Promise.all(subscriptions).catch(e => fail(String(e)))
    return () => {
      window.removeEventListener('keydown', keydown)
      subscriptions.forEach(s => s.then(stop => stop()))
    }
  }, [])
  useEffect(() => {
    if (!notice) return
    const id = window.setTimeout(() => setNotice(''), 8500)
    return () => clearTimeout(id)
  }, [notice])


  const setupVisible=room==='Reverse'||room==='Palette'||room==='Footage'||(room==='Editor'&&!doc)
  const pro=room==='Editor'&&reviewing
  const creative=room==='Design'||room==='Trials'
  const shared={desk,save:writeDesk,plan,go,busy:!!busy||writing||!loaded,notify:setNotice}
  function slides(topic:string){if(topic.trim())startSlides({topic:topic.trim(),hook:'',id:uid()});go('Slides')}
  function write(topic:string,hook:string){startScript({topic,hook,id:uid()});go('Scripts')}
  return <div className={'desk'+(prefs.theme.scale>100?' scaled':'')+(pro?' focus-edit':'')} style={prefs.style} data-dark={prefs.dark}>
    <Sidebar room={room} go={go} profile={desk.profile} plan={plan} help={()=>{player.current?.pause();setHelp(true)}}
      active={!!doc} count={tray.visuals.length+Number(!!tray.main)}/>
    <div className="paper" ref={scroll}>
      {prefs.info?.engine===false&&room!=='Settings'&&<div className="engine-banner">
        <CircleAlert/><span>Set up FFmpeg and FFprobe to open and export media.</span>
        <button className="primary" onClick={()=>go('Settings')}>Open Settings</button>
      </div>}
      <div hidden={room!=='Home'}><Home keys={keys} write={write} slides={slides} format={format} setFormat={setFormat} visible={room==='Home'} stage={stage} reference={path=>void match(path)} reuse={reuse} openTray={()=>chooseMode('Talking video')} desk={desk} open={begin} go={go} plan={plan} active={clip?.name} busy={!!busy}/></div>
      {room==='Create'&&<Create meme={()=>go('Meme')} choose={chooseMode} open={begin} busy={!!busy}/>}
      <div hidden={room!=='Meme'}><Meme active={room==='Meme'} info={prefs.info} settings={()=>go('Settings')} keys={keys} incoming={incoming} busy={!!busy} task={task} insert={path=>stage([path],'visuals')}/></div>
      {room==='Settings'&&<Preferences prefs={prefs}/>}
      {creative&&(!clip||!edit)&&<div className="sheet">
        <header className="page-title"><h1>{room==='Trials'?'Trial reels':'Text & sound'}</h1>
          <p>{room==='Trials'?'Use one recording to compare 12 looks. Choose which versions to keep.':'Place text, photos and badges on your recording and mix local audio.'}</p>
        </header>
        <section className="panel field-guide start-design">
          <h2>Choose a starting point</h2>
          <p>Opening a recording here keeps all its frames. You can still cut it later or apply Auto Trim.</p>
          <button className="primary" disabled={!!busy} onClick={()=>request({input:'file',purpose:'Cut',enter:room})}><FolderOpen/>Choose video or project</button>
          <button className="soft" disabled={!!busy} onClick={()=>request({input:'example',purpose:'Cut',enter:room})}>Use the built-in sample</button>
        </section>
      </div>}
      {clip&&edit&&<div hidden={!creative}><Finish key={clip.id} {...shared} active={creative} clip={clip} edit={edit} task={task} trials={room==='Trials'} change={change} pending={setDesignPending}/></div>}
      {loaded&&<div hidden={room!=='Slides'}><Slides {...shared} deck={chosenDeck} seed={slideSeed} task={task} active={room==='Slides'} pending={setSlidesPending}/></div>}
      {loaded&&<div hidden={room!=='Scripts'}><Scripts {...shared} active={room==='Scripts'} pending={setScriptPending} keys={keys} seed={seed}/></div>}
      {room==='Hooks'&&<Hooks {...shared} write={write}/>}
      {(room==='Strategy'||room==='Results')&&<Insights {...shared} strategy={room==='Strategy'} write={write}/>}
      {room==='Calendar'&&<Calendar {...shared}/>}
      {room==='Review'&&<Weekly {...shared}/>}
      {(room==='Partners'||room==='Accounts')&&<Business {...shared} accounts={room==='Accounts'}/>}
      {(room==='Cut'||room==='Trim'||room==='Erase'||room==='Captions')&&<CutTools room={room} clip={clip} edit={edit} busy={!!busy} task={task} go={go} change={change} preset={preset} setPreset={setPreset}
        open={sample=>request({input:sample?'example':'file',purpose:room})} undo={!!doc?.history.past.length} remove={s=>choose('manual',s)}
        speechReady={prefs.info?.speech} save={save} redo={!!doc?.history.future.length}
        timeline={()=>{go('Editor');startReview()}} preview={()=>{go('Editor');void finishReview()}}/>}
      {room==='Brain'&&<Brain profile={desk.profile} save={profile=>writeDesk({...desk,profile})} busy={writing||!!busy||!loaded}/>}
      {room==='Ideas'&&<Ideas desk={desk} plan={plan} go={go} busy={!!busy}
        timeline={path=>request(path?{input:'auto',files:[path]}:{input:'project'})}
        slides={id=>{if(slidesPending)setNotice('Save or discard the current carousel before opening another.');else showDeck({id,load:uid()});go('Slides')}}/>}
      <div hidden={!setupVisible}>
        <Setup scanMode={scanMode} setScanMode={setScanMode} visualReady={prefs.info?.visual} speechReady={prefs.info?.speech} reference={selectedStyle} room={room} mode={mode} go={go} tray={tray} setTray={setTray} stage={stage} preset={preset} setPreset={setPreset}
          desktop={desktop} busy={!!busy} open={begin} task={task} notify={setNotice}/>
      </div>
      {doc&&clip&&edit&&<main hidden={room!=='Editor'} className={reviewing?'reviewing':'simple'}>
        <header className="app-bar">
          <button type="button" className="home-action" aria-label="Close project" title="Close project" disabled={!!busy} onClick={()=>request('home')}><X/></button>
          <div className="filename"><span className="name" title={clip.name}>{clip.name}</span>
            {clip.example&&<span className="sample">Sample</span>}
            {dirty&&<span className="unsaved">Unsaved</span>}</div>
          {reviewing?<div className="history">
            <button disabled={!!busy||!doc.history.past.length} title="Undo (Ctrl+Z)" aria-label="Undo" onClick={()=>change('undo')}><Undo2/></button>
            <button disabled={!!busy||!doc.history.future.length} title="Redo (Ctrl+Y)" aria-label="Redo" onClick={()=>change('redo')}><Redo2/></button>
            <button className="done" disabled={!!busy} onClick={()=>void finishReview()}><Check/>Done</button>
          </div>:<div className="tool-menu" onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))setTools(false)}}
              onKeyDown={e=>{if(e.key==='Escape')setTools(false)}}>
            <button aria-expanded={tools} onClick={()=>setTools(!tools)}><SlidersHorizontal/>Tools<ChevronDown/></button>
            {tools&&<div className="panel">
              <button disabled={!!busy} className="review-action" onClick={()=>{setTools(false);startReview()}}><Film/>Pro Timeline</button>
              <button disabled={!!busy} onClick={()=>go('Design')}>Text &amp; sound</button>
              <button disabled={!!busy} onClick={()=>go('Captions')}>Captions</button>
              <button disabled={!!busy} onClick={()=>go('Erase')}>Magic Eraser</button>
              <button disabled={!!busy} onClick={()=>go('Trials')}>Trial reels</button>
              <button disabled={!!busy} onClick={()=>go('Footage')}><FolderOpen/>Footage tray</button>
            </div>}
          </div>}
          <button className="save-project" title="Save project (Ctrl+S)" disabled={!!busy} onClick={()=>void save()}><Save/>Save project</button>
          <button className="primary" title="Export MP4 (Ctrl+E)" disabled={!!busy} onClick={()=>void render(false)}><ArrowUpFromLine/>Export MP4</button>
        </header>
        <div className="workspace">
          <Player key={clip.id} ref={player} clip={clip} edit={edit} firstPreview={doc.firstPreview} setFrame={setFrame}
            render={()=>render(true)} fail={fail}/>
          {reviewing&&<Inspector key={'review-'+clip.id} clip={clip} edit={edit} regions={regions} selected={selection}
            change={change} choose={choose} jump={span=>{setSelection(span);seek(span.start)}} preview={review}/>}
        </div>
        {reviewing?<Timeline key={clip.id} clip={clip} edit={edit} frame={frame} regions={regions} selection={selection}
          simple={false} onReview={startReview} select={setSelection} seek={seek} cut={()=>selection&&choose('manual',selection)}
          protect={()=>selection&&choose('protect',selection)}/>:
          <div className="cut-info"><Film/><span>{edit.cuts.length} {edit.cuts.length===1?'cut':'cuts'} · {seconds(duration(edit.cuts))} trimmed
            {clip.montage&&(clip.montage.assets.length?' · '+(edit.inserts?.length??0)+' of '+clip.montage.assets.length+' visuals placed':' · '+clip.montage.recipe?.name)}
            {!!edit.masks?.length&&' · '+edit.masks.length+(edit.masks.length===1?' area':' areas')}</span>
            <button className="soft design-link" disabled={!!busy} onClick={()=>go('Design')}>{designPending?'Finish design':'Text & sound'}</button>
            <button className="soft" disabled={!!busy} onClick={startReview}>Review cuts</button>
          </div>}
      </main>}
    </div>
    {planning&&<Planner accounts={(desk.library?.accounts||[]).map(a=>a.handle)} remove={desk.ideas.some(i=>i.id===planning.value.id)?()=>void writeDesk({...desk,ideas:desk.ideas.filter(i=>i.id!==planning.value.id)}):undefined} initial={planning} close={()=>setPlanning(undefined)} busy={writing||!loaded}
      save={idea=>void writeDesk({...desk,ideas:[idea,...desk.ideas.filter(i=>i.id!==idea.id)]})}/>}
    {dragging&&<div className="drop"><FolderOpen/>{room==='Reverse'?'Drop one reference video':room==='Meme'?'Drop a meme reference, or your shot and a reference together':'Drop videos and visuals here, or one .hncut project'}</div>}
    {busy&&<JobStatus label={busy} cancel={cancellable?()=>{setCancellable(false);invoke('cancel').catch(e=>fail(String(e)))}:undefined}/>}
    {next&&<Modal title="Save your changes?" close={()=>setNext(null)}>
      <p>Save a project to reopen this edit later. Your source video stays unchanged.</p>
      <div className="actions">
        <button onClick={()=>setNext(null)}>Cancel</button>
        <button className="discard" onClick={()=>void confirm(next,false)}>Discard</button>
        <button className="primary" onClick={()=>void confirm(next,true)}>Save project</button>
      </div>
    </Modal>}
    {error&&!busy&&<Modal title="Couldn’t finish" close={()=>fail('')}>
      <div className="problem"><CircleAlert/><p role="alert">{error}</p></div>
      <div className="actions"><button onClick={()=>fail('')}>Dismiss</button>
        {error.startsWith('This desk changed in another window.')&&<button className="primary" onClick={reloadDesk}>Load latest desk</button>}
      </div>
    </Modal>}
    {help&&<Modal title="Keyboard shortcuts" close={()=>setHelp(false)}>
      <dl className="shortcut-list">{shortcuts.map(([what,key])=><div key={key}><dt>{what}</dt><dd><kbd>{key}</kbd></dd></div>)}</dl>
      <p>Drop files to collect them in the tray. In Editor, open Tools → Pro Timeline to cut or protect a selection.</p>
    </Modal>}
    {notice&&!busy&&<div className="notice" role="status"><span>{notice}</span>
      <button aria-label="Dismiss notification" onClick={()=>setNotice('')}><X/></button></div>}
  </div>
}
createRoot(document.getElementById('root')!).render(<App/>)

