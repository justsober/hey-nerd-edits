import { useCallback, useEffect, useState, type CSSProperties } from 'react'
import { Archive, Check, FolderOpen, Minus, Plus, RefreshCw, RotateCcw, Settings, Wrench } from 'lucide-react'
import { invoke, isTauri } from '@tauri-apps/api/core'

const palettes=[
  ['Hey Nerd','#f6f3e9','#143933','#a63e20'],
  ['Editorial','#f7f4ee','#5e1e28','#6e2430'],
  ['White','#ffffff','#f2f2f2','#343434'],
  ['Grey','#e9ecef','#32363c','#364969'],
  ['Dark','#212121','#181818','#805966'],
  ['Black','#050505','#000000','#673146'],
  ['Forest','#eff2ea','#203f36','#265848'],
  ['Ink','#e7edf6','#172b44','#2353a9'],
  ['Night desk','#182622','#101c18','#eb9b65']
]
const defaults={bg:palettes[0][1],side:palettes[0][2],accent:palettes[0][3],scale:100}
type Theme=typeof defaults
export type Info={workspace:string;engine:boolean;ffmpeg:string;ffprobe:string;python:boolean;visual:boolean;faces:boolean;version:string
  speech:boolean;setup:boolean;share:boolean;mode:'Workspace'|'Installed'|'Portable'}
const storeKey='hey-nerd-appearance-v2'
function restore(){
  try{
    const current=localStorage.getItem(storeKey)
    const t=JSON.parse(current||localStorage.getItem('hey-nerd-appearance-v1')||'{}')
    if(!current&&t.bg==='#f7f4ee'&&t.side==='#5e1e28'&&t.accent==='#6e2430')return {...defaults,scale:Number.isInteger(t.scale)&&t.scale>=75&&t.scale<=150?t.scale:100}
    if([t.bg,t.side,t.accent].every(c=>/^#[0-9a-f]{6}$/i.test(c))&&Number.isInteger(t.scale)&&t.scale>=75&&t.scale<=150)return t as Theme
  }catch{}
  return defaults
}
function luminance(hex:string){
  const [r,g,b]=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4)
  return .2126*r+.7152*g+.0722*b
}
const light=(hex:string)=>luminance(hex)>.179
function contrast(a:string,b:string){
  const x=luminance(a)+.05,y=luminance(b)+.05
  return Math.max(x,y)/Math.min(x,y)
}

function Colour({label,value,onChange}:{label:string;value:string;onChange:(value:string)=>void}){
  const [draft,edit]=useState(value)
  useEffect(()=>edit(value),[value])
  const valid=/^#?[a-f\d]{6}$/i.test(draft)
  function commit(){
    if(valid)onChange('#'+draft.replace('#','').toLowerCase())
    else edit(value)
  }
  return <div className="colour-line"><span>{label}</span>
    <input className="hex" type="text" spellCheck={false} aria-label={label+' hex'} maxLength={7}
      value={draft.toUpperCase()} onChange={e=>edit(e.target.value)} onBlur={commit}
      onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur();if(e.key==='Escape')edit(value)}}/>
    <input aria-label={label+' colour'} type="color" value={value} onChange={e=>onChange(e.target.value)}/>
  </div>
}

export function usePreferences(){
  const [theme,set]=useState<Theme>(restore)
  const [info,inspect]=useState<Info>()
  const [problem,issue]=useState(false)
  const [checkError,report]=useState('')
  const [checking,check]=useState(false)
  const refresh=useCallback(async()=>{
    if(!isTauri())return
    check(true)
    try{inspect(await invoke<Info>('system_info'));report('')}
    catch(e){report('Tool check failed. '+String(e))}
    finally{check(false)}
  },[])
  const dark=!light(theme.bg)
  function update(patch:Partial<Theme>){set(prev=>({...prev,...patch}))}
  function zoom(delta:number){set(prev=>({...prev,scale:delta?Math.max(75,Math.min(150,prev.scale+delta)):100}))}
  useEffect(()=>{
    try{localStorage.setItem(storeKey,JSON.stringify(theme));issue(false)}catch{issue(true)}
  },[theme])
  useEffect(()=>{
    void refresh()
    function handle(e:KeyboardEvent){
      if(!(e.ctrlKey||e.metaKey)||e.altKey)return
      if(['+','=','-','0'].includes(e.key)){
        e.preventDefault();zoom(e.key==='0'?0:e.key==='-'?-5:5)
      }
    }
    window.addEventListener('keydown',handle)
    return ()=>window.removeEventListener('keydown',handle)
  },[refresh])
  const text=light(theme.side)?'#000000':'#ffffff'
  const ink=light(theme.accent)?'#000000':'#ffffff'
  const link=contrast(theme.bg,theme.accent)>=4.5&&contrast(dark?'#333333':'#ffffff',theme.accent)>=4.5
    ?theme.accent:dark?'#ffdae2':'#371c26'
  const style={
    '--app-scale':String(theme.scale/100),'--hn-paper':theme.bg,'--color-paper':theme.bg,'--hn-sidebar':theme.side,
    '--nav-text':text,'--nav-quiet':'color-mix(in srgb,'+text+' 76%,'+theme.side+')',
    '--color-accent':theme.accent,'--color-accent-ink':ink,
    '--color-accent-hi':'color-mix(in srgb,'+theme.accent+' 84%,'+(light(theme.accent)?'white':'black')+')',
    '--link':link,'--color-focus':link,
    '--hn-blush':'color-mix(in srgb,'+theme.accent+' 11%,var(--surface))',
    '--color-hover':'color-mix(in srgb,'+theme.accent+' 12%,var(--surface))'
  } as CSSProperties
  return {style,dark,theme,update,zoom,info,problem,refresh,checking,checkError}
}

export function Preferences({prefs}:{prefs:ReturnType<typeof usePreferences>}){
  const {theme,update,zoom,info,problem,refresh,checking,checkError}=prefs
  const [error,fail]=useState('')
  async function open(location:'workspace'|'exports'|'share'|'setup'){
    try{fail('');await invoke('open_location',{location})}catch(e){fail(String(e))}
  }
  useEffect(()=>{
    const onFocus=()=>void refresh()
    window.addEventListener('focus',onFocus)
    return ()=>window.removeEventListener('focus',onFocus)
  },[refresh])
  return <div className="sheet prefs">
    <header className="page-title"><h1>Settings</h1><p>Changes save automatically in this workspace.</p></header>
    <div className="tool-grid">
      <div className="tray-side">
      <section className="panel field-guide"><h2>App palette</h2>
        <div className="theme-picker">{palettes.map(([label,bg,side,accent])=>{
          const selected=bg===theme.bg&&side===theme.side&&accent===theme.accent
          return <button key={label} aria-pressed={selected} onClick={()=>update({bg,side,accent})}>
            <span style={{background:bg,borderLeftColor:side}}><i style={{background:accent}}/></span>
            {label}{selected&&<Check/>}
          </button>
        })}</div>
        <h2>Custom colours</h2>
        {(['bg','side','accent'] as const).map((k,i)=><Colour key={k} label={['Background','Sidebar','Accent'][i]}
          value={theme[k]} onChange={v=>update({[k]:v})}/>)}
        <button className="soft reset-look" onClick={()=>update(defaults)}><RotateCcw/>Restore original appearance</button>
        {problem&&<small role="alert"><Settings/> Changes only apply until the app closes.</small>}
      </section>
      <section className="panel field-guide sharing">
        <h2>Share Hey Nerd Edits</h2>
        <p>Send the original Windows installer or the untouched portable ZIP. Your working folder can contain private projects and media.</p>
        {info?.share&&<button className="primary open-share" onClick={()=>void open('share')}><Archive/>Show files to share</button>}
        <small>On a new PC, run Setup.exe or extract the ZIP and run SetupTools.exe. Check the video engine, then open Hey Nerd Edits.</small>
      </section>
      </div>
      <div className="tray-side">
        <section className="panel field-guide"><h2>App scale</h2>
          <div className="scale-step">
            <button aria-label="Zoom out" disabled={theme.scale<=75} onClick={()=>zoom(-5)}><Minus/></button>
            <output>{theme.scale}%</output>
            <button aria-label="Zoom in" disabled={theme.scale>=150} onClick={()=>zoom(5)}><Plus/></button>
          </div>
          <input aria-label="App scale" type="range" min="75" max="150" step="5" value={theme.scale} onChange={e=>update({scale:+e.target.value})}/>
          <small>Press Ctrl + K to search every sidebar tool. Use Ctrl + comma for Settings.</small>
          <small>Ctrl + plus to enlarge, Ctrl + minus to shrink. Ctrl + 0 returns to 100%. Video size stays the same.</small>
          <button className="soft" onClick={()=>zoom(0)}>Reset scale</button>
        </section>
        <section className="panel field-guide system-info">
          <div className="line"><h2>Tools &amp; storage</h2>
            <button className="check-tools" aria-label="Recheck tools" title="Recheck tools" disabled={checking} onClick={()=>void refresh()}><RefreshCw/></button></div>
          {checkError&&<small role="alert">{checkError}</small>}
          {info&&<>
            <small>Hey Nerd Edits {info.version} · {info.mode} · Windows x64</small>
            <p>FFmpeg &amp; FFprobe <strong>{info.engine?'Ready':'Setup needed'}</strong></p>
            <small>FFmpeg {info.ffmpeg}<br/>FFprobe {info.ffprobe}</small>
            <p>Speech transcription <strong>{info.speech?'Ready':'Optional'}</strong></p>
            <p>Local vision <strong>{info.visual?'Ready':'Optional'}</strong></p>
            <p>Face fit <strong>{info.visual&&info.faces?'Ready':'Optional'}</strong></p>
            <p>Assistant runtime <strong>{info.python?'Ready':'Optional'}</strong></p>
            {info.setup?<button className={info.engine?'soft':'primary'} onClick={()=>void open('setup')}><Wrench/>Set up tools</button>:
              !info.engine&&<small>Get the complete package and run SetupTools.exe, or add FFmpeg and FFprobe to your PATH.</small>}
            <hr/><small className="workspace-path">{info.workspace}</small>
            <div className="line wrap"><button className="soft" onClick={()=>void open('workspace')}><FolderOpen/>Workspace</button>
              <button className="soft" onClick={()=>void open('exports')}><FolderOpen/>Exports</button></div>
          </>}
          {error&&<small role="alert">{error}</small>} 
        </section>
        <section className="panel field-guide">
          <h2>Keeping your work</h2>
          <p>Save projects as .hncut files to keep the timeline editable. Keep the original clips and the workspace’s data folder together. Export an MP4 for someone who only needs the video.</p>
          <small>Imported pictures, audio, scripts and post metrics stay in the workspace. A saved project may contain transcript text. Assistant requests show you the content before you send it.</small>
        </section>
      </div>
    </div>
  </div>
}
