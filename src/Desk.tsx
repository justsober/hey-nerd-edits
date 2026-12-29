import { useEffect, useRef, useState, type ReactNode } from 'react'
import { invoke,isTauri } from '@tauri-apps/api/core'
import {
  ArrowRight, ArrowUpRight, CalendarDays, ChartNoAxesColumn, Check,
  CirclePlay, Clapperboard, Clock3, Copy, FilePenLine, FlaskConical, FolderOpen,
  HardDrive, House, Images, Keyboard, LayoutGrid, Lightbulb, Mic, NotebookPen, Palette,
  PenLine, Plus, ScanFace, UserRound, Video, X, type LucideIcon,
} from 'lucide-react'
import { Composer, types, type Format, type Keys } from './Channel'
import { Shelf, type Entry, type ShelfActions } from './Shelf'
import { Captions, Smile, ScanLine, Eraser, Settings, Scissors, AudioLines, Search, WandSparkles, CalendarCheck, BriefcaseBusiness, BookMarked, Sparkles, Users, BatteryLow } from 'lucide-react'
import { status,statuses,localDay,changeDate, type Library } from './library'
import { takePictures,picture } from './artwork'

export type Room = 'Home' | 'Create' | 'Editor' | 'Footage' | 'Ideas' | 'Brain' | 'Palette' | 'Meme' | 'Reverse' | 'Settings' | 'Cut' | 'Trim' | 'Erase' |
 'Captions'|'Design'|'Trials'|'Slides'|'Strategy'|'Scripts'|'Hooks'|'Calendar'|'Results'|'Review'|'Partners'|'Accounts'
export type Mode = 'Talking video' | 'B-roll reel' | 'B-roll + voice-over' | 'Day vlog' | 'Carousel' | 'Trial reels'
export type Profile = Record<string,string>
export type Idea = { id: string; scenes?:string; topic: string; format: string; angle: string; script: string; date: string; hooks: string; status?:string; time?:string; sources?:string; account?:string }
export type DeskData = { revision: number; profile: Profile; ideas: Idea[];library?:Partial<Library> }
export const emptyDesk: DeskData = {revision:0, profile:{}, ideas:[]}
type Navigate = (room:Room) => void
export type Plan = (field?: keyof Idea, format?:string, topic?:string, idea?:Idea, script?:string) => void
export const displayName = (p:Profile) => p.name?.trim() || 'Creator'
const fields = [
  ['name', 'Your name', 'Your first name'], ['handle', 'Instagram handle', '@yourhandle'],
  ['language', 'Language', 'English, Hindi or Hinglish'], ['goal', 'Vision & goals', 'What would you like to make this year?'],
  ['audience', 'Your audience', 'Who watches your work?'], ['voice', 'Voice & taste', 'How do you sound on camera?'],
  ['proof', 'What works', 'A post that landed and why'], ['style','Editing style','Colours, captions and pacing'],
  ['page', 'Your page', 'What do you cover?'], ['story','Story bank','A personal detail worth sharing'],
  ['strategy','Strategy','What will you try next?'], ['footage','Footage','What do you like to film?'],
  ['business','Partnerships','Categories, rates and boundaries for collaborations'],
]
const completion = (profile: Profile) => Math.round(fields.filter(([key]) => profile[key]?.trim()).length / fields.length * 100)
const modes: [Mode, LucideIcon, string][] = [
  ['Talking video',UserRound,'Trim quiet pauses, add cutaways and keep your voice front and centre.'],
  ['B-roll reel',Video,'Choose a main clip and layer photos or other shots over it.'],
  ['B-roll + voice-over',Mic,'Match visuals to a voice track recorded in your main video.'],
  ['Day vlog',Clock3,'Start with your day’s main recording and add the moments in between.'],
  ['Carousel',Copy,'Turn a script or photo set into editable portrait slides.'],
  ['Trial reels',FlaskConical,'Compare 12 variations, export your picks and plan posting dates.'],
]
export function Modal({title, children, close}: {title:string; children:ReactNode; close:()=>void}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return <dialog ref={ref} aria-label={title} onCancel={e => { e.preventDefault(); close() }}>
    <div className="dialog-heading"><h2>{title}</h2>
      <button type="button" aria-label="Close" onClick={close}><X /></button>
    </div>
    {children}
  </dialog>
}

export function Sidebar({room,go,profile,plan,help,active,count}:{
  room:Room; go:Navigate; profile:Profile; plan:Plan; help:()=>void; active:boolean; count:number
}) {
  const [filter,find]=useState('')
  const query=useRef<HTMLInputElement>(null)
  const nav=useRef<HTMLElement>(null)
  useEffect(()=>{
    const focus=(e:KeyboardEvent)=>{if(e.ctrlKey&&e.key.toLowerCase()==='k'&&!document.querySelector('dialog[open]')){e.preventDefault();query.current?.focus();query.current?.select()}}
    window.addEventListener('keydown',focus)
    return ()=>window.removeEventListener('keydown',focus)
  },[])
  useEffect(()=>{nav.current?.querySelector('[aria-current]')?.scrollIntoView({block:'nearest'})},[room])
  const item = (name:Room, Icon:LucideIcon, label:string=name, extra?:ReactNode,aliases='') =>
    name!=='Settings'&&!(name+' '+label+' '+aliases).toLowerCase().includes(filter.trim().toLowerCase())?null:<button data-room={name} aria-current={room===name?'page':undefined} onClick={()=>{find('');go(name)}}>
      <Icon/>{label}{extra && <small>{extra}</small>}
    </button>
  return <aside className="sidebar" aria-label="Creator desk">
    <div className="wordmark"><BatteryLow/><span>Hey Nerd <i>Edits</i></span></div>
    <button className="new-idea" onClick={()=>plan()}><Plus/>New idea</button>
    <label className="find-room"><Search/><input ref={query} type="search" placeholder="Find a tool" aria-label="Find a tool" value={filter} onChange={e=>find(e.target.value)} onKeyDown={e=>{
      if(e.key==='Escape')find('')
      if(e.key==='Enter'){const target=nav.current?.querySelector('button')??(filter.trim()&&'settings'.includes(filter.trim().toLowerCase())?nav.current?.parentElement?.querySelector<HTMLButtonElement>('[data-room=Settings]'):null);target?.click()}
    }}/>{!filter&&<kbd>Ctrl K</kbd>}</label>
    <nav ref={nav} className={filter?'filtering':''}>
      {item('Home',House)}
      {item('Create',LayoutGrid)}
      <h3>Edit</h3>
      {item('Editor',Clapperboard,'Editor',active?'Open':undefined)}
      {item('Cut',Scissors,'Video Cut')}
      {item('Trim',AudioLines,'Auto Trim')}
      {item('Erase',Eraser,'Magic Eraser')}
      {item('Captions',Captions,'Captions',null,'subtitles srt transcribe speech')}
      {item('Reverse',ScanLine,'Reverse Engineer')}
      {item('Meme',Smile,'Memes')}
      {item('Footage',Images,'Footage tray',count?String(count):undefined)}
      {item('Design',WandSparkles,'Text & sound',null,'music photo overlays crop layers')}
      {item('Slides',Copy,'Carousel builder')}
      {item('Trials',FlaskConical,'Trial reels',null,'versions variations')}
      <h3>Plan</h3>
      {item('Ideas',NotebookPen,'My projects',null,'ideas')}
      {item('Strategy',Sparkles,'Strategist',null,'outliers')}
      {item('Scripts',PenLine,'Scriptwriter')}
      {item('Hooks',BookMarked,'Hook bank')}
      {item('Calendar',CalendarDays,'Calendar',null,'schedule')}
      <h3>Review</h3>
      {item('Review',CalendarCheck,'Weekly review')}
      {item('Results',ChartNoAxesColumn,'Results')}
      {item('Partners',BriefcaseBusiness,'Brand deals')}
      {item('Accounts',Users,'Social accounts',null,'social manager')}
      <h3>Personalise</h3>
      {item('Brain',ScanFace,'Brain',completion(profile)+'%')}
      {item('Palette',Palette)}
      {filter&&<small className="no-match">{'settings'.includes(filter.trim().toLowerCase())?'Press Enter for Settings':'No matching tools'}</small>}
    </nav>
    <div className="sidebar-end">{item('Settings',Settings)}<div className="person"><span>{displayName(profile)[0].toUpperCase()}</span>
      <div><strong>{displayName(profile)}</strong><small><HardDrive/>Local workspace</small></div>
      <button title="Keyboard shortcuts (?)" aria-label="Keyboard shortcuts" onClick={help}><Keyboard/></button>
    </div></div>
  </aside>
}

type Landing = ShelfActions & {
  keys:Keys;format:Format;setFormat:(s:Format)=>void;openTray:()=>void;
  desk:DeskData; go:Navigate; plan:Plan; open:(input:'example'|'project')=>void
  active?:string; busy:boolean; write:(topic:string,hook:string)=>void; slides:(topic:string)=>void
}
const prompts=['Reel','Slides','Not sure',...types.map(t=>t.title)]
export function Home({desk,go,plan,open,active,busy,format,setFormat,keys,openTray,write,slides,...actions}:Landing) {
  const now = new Date()
  const greeting = now.getHours()<12?'Morning':now.getHours()<17?'Afternoon':'Evening'
  const name = displayName(desk.profile).split(/\s+/)[0]
  const date=localDay(now)
  const upcoming=desk.ideas.filter(i=>status(i)!=='Posted').sort((a,b)=>(a.date||'9999').localeCompare(b.date||'9999')).slice(0,4)
  const week=desk.ideas.filter(i=>i.date>=date&&i.date<changeDate(date,7)&&status(i)!=='Posted')
  const menu:[Room,string][]=[['Strategy','Find an angle'],['Scripts','Write'],['Footage','Collect'],['Editor','Edit'],['Trials','Compare'],['Calendar','Plan dates']]
  return <div className="sheet landing">
    <div className="desk-heading">
      <header className="greeting"><time>{now.toLocaleDateString('en-US',{weekday:'long',month:'long',day:'numeric'})}</time><h1>{greeting}, {name}.</h1>
        <button onClick={()=>go('Brain')}><ScanFace/>Creator profile · {completion(desk.profile)}%<ArrowUpRight/></button></header>
      <button className="week-preview" onClick={()=>go('Review')}>
        <span><strong>Weekly review</strong><ArrowUpRight/></span>
        <span>{week.length} planned in the next 7 days</span>
        <span className="week-bars">{Array.from({length:7},(_,n)=>{
          const day=changeDate(date,n),items=week.filter(i=>i.date===day)
          return <i key={day} title={day+' · '+items.length} style={{opacity:items.length?1:.22}}/>
        })}</span>
      </button>
    </div>
    <div className="workbench">
      <section><h2>Start a story</h2><Composer write={write} slides={slides} format={format} setFormat={setFormat} plan={plan} keys={keys} go={go} openTray={openTray}/></section>
      <section className="plan-list"><div className="line"><h2>Up next</h2><button onClick={()=>go('Calendar')} aria-label="Open calendar"><CalendarDays/></button></div>
        {active&&<button className="resume" onClick={()=>go('Editor')}><Clapperboard/><span>Resume edit<strong>{active}</strong></span></button>}
        {upcoming.map(i=><button key={i.id} onClick={()=>plan('topic',i.format,i.topic,i)}><span><small>{i.date||'Undated'} {i.time}</small><strong>{i.topic}</strong></span><em>{status(i)}</em></button>)}
        {!upcoming.length&&<p>Give an idea a date to see it here. You can keep a draft undated, too.</p>}
        <button className="all-projects" onClick={()=>go('Ideas')}>All projects <ArrowRight/></button>
      </section>
    </div>
    <div className="route-line">{menu.map(([to,label],i)=><button key={to} onClick={()=>go(to)}><small>0{i+1}</small>{label}</button>)}</div>
    <Shelf {...actions} go={go} busy={busy}/>
    <div className="section-heading"><h2>On your desk</h2>
      <button className="sample-task" disabled={busy||!isTauri()} onClick={()=>open('example')}><CirclePlay/>Try a sample</button>
      <button disabled={busy||!isTauri()} className="project-task" onClick={()=>open('project')}><FolderOpen/>Open project</button></div>
  </div>
}

export function Create({choose, open, busy,meme}:{meme:()=>void;choose:(m:Mode)=>void;open:Landing['open'];busy:boolean}) {
  return <div className="sheet create-page">
    <header className="page-title"><h1>What do you want to edit?</h1><p>Choose a format to start with your footage or plan a post.</p></header>
    <div className="mode-grid">{modes.map(([name,Icon,desc],i)=>
      <button key={name} className={'paper-card tint-'+i} onClick={()=>choose(name)}>
        <span className="icon-tile"><Icon/></span><strong>{name}</strong><small>{desc}</small>
        <ArrowUpRight className="up-right"/>
      </button>)}</div>
    <button className="meme-card" onClick={meme}><Smile/><span><strong>Add meme</strong><small>Pair your own reaction with a reference, or put yourself in the frame.</small></span><ArrowUpRight/></button>
    <div className="inline-actions"><button disabled={busy||!isTauri()} onClick={()=>open('project')}><FolderOpen/>Open project</button>
      <button disabled={busy||!isTauri()} onClick={()=>open('example')}><CirclePlay/>Try a sample</button></div>
  </div>
}

function IdeaRow({idea,plan}:{idea:Idea;plan:Plan}) {
  return <button onClick={()=>plan('topic',idea.format,idea.topic,idea)}>
    <FilePenLine/><span><strong>{idea.topic}</strong><small>{status(idea)} · {idea.format}{idea.account?' · '+idea.account:''}{idea.date?' · '+idea.date:''}</small></span><ArrowUpRight/>
  </button>
}
export function Ideas({desk,plan,timeline,slides,busy,go}:{desk:DeskData;plan:Plan;timeline:(path?:string)=>void;slides:(id:string)=>void;busy:boolean;go:Navigate}) {
  const [timelines,list]=useState<Entry[]>([])
  const [failure,fail]=useState('')
  const [count,more]=useState(6)
  useEffect(()=>{
    if(!isTauri())return
    let live=true
    invoke<Entry[]>('list_media').then(items=>{if(live)list(items.filter(i=>i.kind==='project'))})
      .catch(e=>{if(live)fail(String(e))})
    return ()=>{live=false}
  },[])

  const [needle,search]=useState('')
  const [filter,show]=useState('All')
  const matches=(s:string)=>s.toLowerCase().includes(needle.trim().toLowerCase())
  const videos=timelines.filter(t=>matches(t.name))
  const decks=(desk.library?.decks||[]).filter(d=>matches(d.title))
  const ideas=desk.ideas.filter(i=>(filter==='All'||status(i)===filter)&&matches([i.topic,i.hooks,i.script,i.account,i.angle].join(' ')))
  return <div className="sheet projects"><header className="page-title"><h1>My projects</h1>
    <p>Open a local edit or a carousel. Search your ideas, scripts and posting plans.</p></header>
    <div className="line wrap project-search">
      <input type="search" aria-label="Search projects" placeholder="Search projects, hooks or accounts" value={needle} onChange={e=>search(e.target.value)}/>
      <button className="primary" disabled={busy} onClick={()=>timeline()}><FolderOpen/>Open .hncut</button>
    </div>
    <div className="section-heading"><h2>Video timelines</h2><button disabled={busy} onClick={()=>go('Cut')}>Video Cut<ArrowRight/></button></div>
    {failure&&<small role="alert">{failure}</small>}
    {videos.length?<div className="recents">{videos.slice(0,count).map(t=><button key={t.path} title={t.path} disabled={busy} onClick={()=>timeline(t.path)}>
      <Clapperboard/><span><strong>{t.name}</strong><small>Editable project</small></span><ArrowUpRight/></button>)}</div>:
      <p>{needle?'No matching timelines.':'Use Save project in the editor. Choose Open .hncut for files outside this workspace.'}</p>}
    <div className="section-heading"><h2>Carousels</h2><button onClick={()=>go('Slides')}>Builder<ArrowRight/></button></div>
    {decks.length?<div className="recents">{decks.slice(0,count).map(b=><button key={b.id} onClick={()=>slides(b.id)}>
      <Copy/><span><strong>{b.title}</strong><small>{b.pages.length} slides · {b.ratio}</small></span><ArrowUpRight/></button>)}</div>:
      <p>{needle?'No matching carousels.':'Save a draft in Carousel builder to see it here.'}</p>}
    <div className="section-heading wrap"><h2>Ideas &amp; scripts</h2>
      <button onClick={()=>go('Scripts')}>Scriptwriter<ArrowRight/></button>
      <select aria-label="Filter by status" value={filter} onChange={e=>show(e.target.value)}>{['All',...statuses].map(f=><option key={f}>{f}</option>)}</select>
    </div>
    <div className="recents">{ideas.slice(0,count*2).map(idea=><IdeaRow key={idea.id} idea={idea} plan={plan}/>)}
      <button onClick={()=>plan()}><Lightbulb/>Start another idea<Plus/></button></div>
    {(videos.length>count||decks.length>count||ideas.length>count*2)&&<button className="below soft" onClick={()=>more(count+6)}>Show more</button>}
  </div>
}

export type Planning = {focus:keyof Idea; value:Idea}
export function Planner({initial,close,save,busy,accounts,remove}:{initial:Planning;close:()=>void;save:(i:Idea)=>void;busy:boolean;accounts:string[];remove?:()=>void}) {
  const [idea,set] = useState(initial.value)
  const [confirm,setConfirm]=useState(false)
  const [deleting,setDeleting]=useState(false)
  const [copied,copy]=useState(false)
  const sceneMode=idea.format==='Host + 3D'||idea.format==='Faceless 3D'
  const brief=['HeyNerd · '+idea.format+' · 9:16',idea.topic,idea.angle,'Narration',idea.script,'Shot list',idea.scenes,
    'Use the Blender education workflow. Build original scenes. Check sources and show one frame for approval before rendering.'].join('\n')
  const carousel=idea.format==='Carousel'||idea.format==='Slides'
  const bind=(field:keyof Idea)=>({
    value:idea[field]||'',autoFocus:initial.focus===field,
    onChange:(e:React.ChangeEvent<HTMLInputElement|HTMLTextAreaElement|HTMLSelectElement>)=>{copy(false);setDeleting(false);set({...idea,[field]:e.target.value});setConfirm(false)},
  })
  function leave(){if(!busy){if(initial.value===idea||confirm) close(); else setConfirm(true)}}
  return <Modal title={carousel?'Carousel plan':idea.format==='Trial reels'?'Trial reel plan':'Your idea'} close={leave}>
    <form className="note-form" onSubmit={e=>{e.preventDefault();if(idea.topic.trim())save(idea)}}>
      <label>Working title<input required maxLength={500} placeholder="What’s the story?" {...bind('topic')}/></label>
      <div className="split"><label>Format<select {...bind('format')}>{[...prompts,'Carousel','Trial reels'].map(f=><option key={f}>{f}</option>)}</select></label>
        <label>Planned date<input type="date" {...bind('date')}/></label></div>
      <div className="split"><label>Status<select {...bind('status')}><option value="">Automatic</option>{statuses.map(f=><option key={f}>{f}</option>)}</select></label>
        <label>Local time<input type="time" {...bind('time')}/></label></div>
      {(!!accounts.length||!!idea.account)&&<label>Social account<select {...bind('account')}><option value="">Unassigned</option>
        {[...new Set([idea.account,...accounts].filter(Boolean))].map(a=><option key={a} value={a}>{a}</option>)}</select></label>}
      <label>Your angle<input maxLength={500} placeholder="Why would someone stop scrolling?" {...bind('angle')}/></label>
      <label>{carousel?'Slide notes':'Script'}<textarea maxLength={10000} rows={4} placeholder={carousel?'One photo and caption per line':'Say it the way you would on camera.'} {...bind('script')}/></label>
      {sceneMode&&<><label>{idea.format==='Host + 3D'?'Host → 3D → return to host':'3D shot list'}<textarea rows={4} maxLength={6000}
        placeholder={idea.format==='Host + 3D'?'Spoken line · switch to 3D · what changes · return cue':'Narration cue · object · motion · camera angle'} {...bind('scenes')}/></label>
        <button className="soft" type="button" onClick={()=>navigator.clipboard.writeText(brief).then(()=>copy(true)).catch(()=>copy(false))}>{copied?'Copied':'Copy Blender brief'}</button></>}
      <label>Hook ideas<textarea maxLength={3000} rows={2} placeholder="One opening per line" {...bind('hooks')}/></label>
      <label>Sources and open questions<textarea maxLength={4000} rows={2} placeholder="Links, credits and facts still to check" {...bind('sources')}/></label>
      {remove&&<div className="line wrap">
        {deleting?<><small>Remove this idea and its planned date? Your media will stay in place.</small>
          <button type="button" onClick={()=>setDeleting(false)}>Cancel</button><button type="button" className="soft" disabled={busy} onClick={remove}>Confirm removal</button></>:
          <><button type="button" onClick={()=>setDeleting(true)} disabled={busy}>Remove idea</button>
          <button type="button" className="soft" disabled={busy||!idea.topic.trim()} onClick={()=>save({...idea,id:crypto.randomUUID(),topic:(idea.topic.slice(0,490)+' · copy'),date:'',time:'',status:'Draft'})}><Copy/>Save a copy</button></>}
      </div>}
      <div className="line wrap"><small>Saved locally. Nothing gets posted.</small>
        {confirm && <button type="button" onClick={leave}>Discard changes</button>}
        <button className="primary" disabled={busy||!idea.topic.trim()}><Check/>Save idea</button></div>
    </form>
  </Modal>
}

export function Brain({profile,save,busy}:{profile:Profile;save:(p:Profile)=>Promise<boolean>;busy:boolean}) {
  const [portrait,show]=useState('')
  const [error,report]=useState('')
  const [choosing,choose]=useState(false)
  useEffect(()=>{
    let mounted=true
    show('')
    if(profile.avatar)picture(profile.avatar).then(img=>{if(mounted)show(img.src)}).catch(()=>report('Choose your profile image again.'))
    return ()=>{mounted=false}
  },[profile.avatar])
  async function photo(){
    choose(true);report('')
    try{const [avatar]=await takePictures(false,1,true);if(avatar)await save({...profile,avatar})}
    catch(err){report(String(err))}
    finally{choose(false)}
  }
  const [editing,edit] = useState<string>()
  const [value,set] = useState('')
  const progress=completion(profile)
  const name=displayName(profile)
  const selected=fields.find(([k])=>k===editing)
  const start=(key:string)=>{edit(key);set(profile[key]??'')}
  return <div className="sheet">
    <header className="page-title"><h1>Your Brain</h1><p>Keep your voice, audience and editing preferences in one place.</p></header>
    <div className="brain-layout">
      <div className="profile panel">
        <span className="avatar" style={{background:'conic-gradient(var(--color-accent) '+progress+'%, var(--color-rule) 0)'}}><span>{portrait?<img src={portrait} alt="Creator"/>:name[0].toUpperCase()}</span></span><h2>{name}</h2>
        <p>{profile.handle||'Creator profile'}</p>
        <button className="soft" disabled={busy||choosing} onClick={photo}>{portrait?'Replace photo':'Add a photo'}</button>
        {profile.avatar&&<button disabled={busy} onClick={()=>save({...profile,avatar:''})}>Clear photo</button>}
        {error&&<small role="alert">{error}</small>}
        <progress max="100" value={progress}/><strong>{progress}% complete</strong>
        <button className="primary" onClick={()=>start(fields.find(([key])=>!profile[key]?.trim())?.[0]||'name')}>
          {progress===100?'Edit name':'Add a detail'}<ArrowRight/></button>
        <button className="soft" onClick={()=>start('proof')}>Edit proof and examples</button>
        <small>Stored on this computer. Each completed field contributes equally.</small>
      </div>
      <section className="panel meters">{fields.map(([key,title])=>
        <button key={key} onClick={()=>start(key)}>
          <span>{title}</span><small title={profile[key]}>{profile[key]||'Add detail'}</small>
          <progress max="1" value={profile[key]?.trim()?1:0}/><PenLine/>
        </button>)}</section>
    </div>
    {selected && <Modal title={selected[1]} close={()=>{if(!busy)edit(undefined)}}><form className="note-form" onSubmit={async e=>{
      e.preventDefault()
      if(await save({...profile,[selected[0]]:value.trim()}))edit(undefined)
    }}>
      <textarea autoFocus disabled={busy} aria-label={selected[1]} placeholder={selected[2]} rows={4}
        maxLength={['name','handle'].includes(selected[0])?40:2000} value={value} onChange={e=>set(e.target.value)}/>
      <button className="primary" disabled={busy}>Save detail</button>
    </form></Modal>}
  </div>
}
