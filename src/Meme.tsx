import { useEffect, useRef, useState } from 'react'
import { invoke } from '@tauri-apps/api/core'
import { Check, Clapperboard, FileImage, ImagePlus, Plus, ScanFace, Smile, X } from 'lucide-react'
import { Modal } from './Desk'
import { KeyField, type Keys } from './Channel'
import { type Composition, draw, imageFrom, type Layout, type TypeStyle } from './memeCanvas'
import { fileName, isVideo } from './tray'
import type { Info } from './Preferences'
import { frameAt, type Entry, Thumb } from './Shelf'

type Shot={path:string;at:number}
type Props={keys:Keys; active:boolean; info?:Info; settings:()=>void; incoming?:string[]; insert:(path:string)=>void;
  task:<T>(label:string,fn:()=>Promise<T>)=>Promise<T|undefined>;busy:boolean}
const layouts:Layout[]=['Solo','Split','Face fit']
const styles:TypeStyle[]=['Classic','Editorial','Punch']
const blank={path:'',at:0}
function useFrame(shot:Shot){
  const [frame,set]=useState<{shot:Shot;img?:HTMLImageElement;error?:string}>()
  useEffect(()=>{
    if(!shot.path)return
    let current=true
    const id=setTimeout(()=>void frameAt(shot.path,shot.at).then(imageFrom).then(img=>{
      if(current)set({shot,img})
    }).catch(err=>{if(current)set({shot,error:String(err)})}),120)
    return ()=>{current=false;clearTimeout(id)}
  },[shot])
  return frame?.shot===shot?frame:undefined
}
export function Meme({keys,active,info,settings,incoming,insert,task,busy}:Props){
  const [mine,own]=useState<Shot>(blank),[ref,template]=useState<Shot>(blank)
  const [layout,layoutTo]=useState<Layout>('Solo')
  const [style,setStyle]=useState<TypeStyle>('Classic')
  const [title,headline]=useState(''),[line,punchline]=useState('')
  const [size,font]=useState(89),[pos,move]=useState(0)
  const [seconds,duration]=useState(3),[voice,audio]=useState(true)
  const [faces,fit]=useState<number[][]>()
  const [offset,place]=useState<[number,number]>([0,0]),[zoom,scale]=useState(1)
  const [generated,generate]=useState<HTMLImageElement>()
  const [ask,confirm]=useState(false),[model,modelTo]=useState('gemini-3.1-flash-image')
  const [saved,output]=useState('')
  const [list,items]=useState<Entry[]>([])
  const [query,search]=useState('')
  const [pickerOpen,togglePicker]=useState(false)
  const canvas=useRef<HTMLCanvasElement>(null)
  const first=useFrame(mine),second=useFrame(ref)
  const drag=useRef<[number,number,number,number]|undefined>(undefined)
  const state:Composition={layout,style,mine:first?.img,ref:second?.img,title,line,size,pos,faces,offset,zoom,generated}
  const face=layout==='Face fit',split=layout==='Split'
  const ready=!!(first?.img&&(!split||second?.img)&&(!face||generated||faces))
  const hasVideo=isVideo(mine.path)||split&&isVideo(ref.path)
  useEffect(()=>{
    if(incoming?.length){
      if(incoming.length===2){own({path:incoming[0],at:0});template({path:incoming[1],at:0});layoutTo('Split')}
      else {template({path:incoming[0],at:0});layoutTo('Split')}
    }
  },[incoming])
  useEffect(()=>{
    if(active&&pickerOpen)invoke<Entry[]>('list_media').then(data=>items(data.filter(i=>i.kind==='meme'))).catch(()=>items([]))
  },[active,saved,pickerOpen])
  useEffect(()=>{fit(undefined);generate(undefined);place([0,0]);scale(1)},[mine,ref,layout])
  useEffect(()=>{
    if(canvas.current)draw(canvas.current,state)
    output('')
  },[first,second,layout,style,title,line,size,pos,faces,offset,zoom,generated,seconds,voice])
  async function pick(isMine:boolean){
    const result=await task('Choosing a photo or clip',()=>invoke<string[]>('pick_files',{kind:'reaction',multiple:false}))
    if(!result?.length)return
    if(isMine)own({path:result[0],at:0})
    else {template({path:result[0],at:0});if(!face)layoutTo('Split')}
  }
  async function align(){
    const result=await task('Finding faces on this computer',()=>invoke<number[][]>('fit_faces',{shots:[mine,ref]}))
    if(result){fit(result);generate(undefined);place([0,0]);scale(1)}
  }
  async function aiPortrait(){
    confirm(false)
    const result=await task('Waiting for Gemini',async()=>{
      const request={provider:'portrait',model:model.trim(),effort:'medium',confirmed:true,key:keys.key.trim(),
        frames:[first!.img!.src,second!.img!.src],
        prompt:'Make a playful, clearly stylised vertical 9:16 reaction meme portrait. Use the person in the first photo as the subject. Keep their features, skin tone and hairstyle. Use only the second picture’s pose, framing and comic expression for inspiration. Make the person recognisable. No text, no logos.'}
      return imageFrom(await invoke<string>('ask_provider',{request}))
    })
    if(result)generate(result)
  }
  async function save(movie:boolean){
    const layer=document.createElement('canvas')
    draw(layer,state,movie)
    const result=await task('Saving your reaction',()=>invoke<string>('save_meme',{
      shots:movie?(split?[mine,ref]:[mine]):[],voice,seconds,png:layer.toDataURL('image/png').split(',')[1]
    }))
    if(result)output(result)
  }
  const slot=(self:boolean)=>{
    const shot=self?mine:ref, set=self?own:template, loaded=self?first:second
    return <div className="shot">
      <button className="pick-shot" onClick={()=>void pick(self)} disabled={busy}>
        {loaded?.img?<img src={loaded.img.src} alt=""/>:<ImagePlus/>}<span><strong>{self?'Your reaction':'Meme reference'}</strong>
        <small title={shot.path}>{shot.path?fileName(shot.path):'Pick photo or clip'}</small></span>
      </button>
      {shot.path&&<button className="clear-shot" aria-label={self?'Remove reaction':'Remove meme'} onClick={()=>set(blank)}><X/></button>}
      {isVideo(shot.path)&&<label>Start (s)<input aria-label={self?'Your start':'Meme start'} type="number" min={0} max={3600} step=".1" value={shot.at} onChange={e=>set({...shot,at:Math.max(0,Number(e.target.value))})}/></label>}
      {loaded?.error&&<small role="alert">{loaded.error}</small>}
    </div>
  }
  const filtered=list.filter(i=>i.name.toLowerCase().includes(query.toLowerCase()))
  return <div className="sheet meme-page">
    <header className="page-title"><h1>Add meme</h1><p>Start with your own reaction. Pair it with a reference or put your face in the scene.</p></header>
    <div className="meme-layout">
      <section className="reaction-preview panel">
        <div className="phone">
          <canvas ref={canvas} width={1080} height={1920} aria-label="Reaction preview" className={faces&&!generated?'adjustable':''}
            onPointerDown={e=>{if(faces&&!generated){e.currentTarget.setPointerCapture(e.pointerId);drag.current=[e.clientX,e.clientY,...offset]}}}
            onPointerMove={e=>{if(drag.current){const [x,y,a,b]=drag.current;const k=1080/e.currentTarget.getBoundingClientRect().width;place([a+(e.clientX-x)*k,b+(e.clientY-y)*k])}}}
            onLostPointerCapture={()=>drag.current=undefined}/>
          {!first?.img&&!(face&&second?.img)&&<button disabled={busy} className="empty-preview" onClick={()=>void pick(true)}><Smile/>Pick your reaction</button>}
          {split&&first?.img&&!second?.img&&<button disabled={busy} className="empty-preview lower" onClick={()=>void pick(false)}><Plus/>Add a reference</button>}
        </div>
        <small>{face&&faces&&!generated?'Drag your face to fine-tune the fit.':'9:16 · 1080 × 1920 · Frame preview'}</small>
      </section>
      <fieldset aria-label="Meme controls" disabled={busy} className="panel reaction-tools">
        <div className="segments">{layouts.map(v=><button key={v} aria-pressed={layout===v} disabled={busy} onClick={()=>layoutTo(v)}>{v}</button>)}</div>
        <div className="shot-pair">{slot(true)}{slot(false)}</div>
        {face&&<div className="face-tools">
          <div className="line wrap">{info?.faces===false?<button className="soft" onClick={settings}><ScanFace/>Set up Face fit</button>:
            <button className="soft" disabled={busy||!first?.img||!second?.img} onClick={()=>void align()}><ScanFace/>Fit locally</button>}
            <button disabled={busy||!first?.img||!second?.img} onClick={()=>confirm(true)}>AI remake · Gemini</button></div>
          <small>Local fit places a feathered face cutout on the reference. Choose one clear face per frame. AI remake creates a new still.</small>
          {faces&&!generated&&<label>Face size<input type="range" min=".5" max="2" step=".01" value={zoom} onChange={e=>scale(Number(e.target.value))}/></label>}
          {generated&&<button onClick={()=>generate(undefined)}>Back to local image</button>}
        </div>}
        <label>Setup<input value={title} maxLength={100} placeholder="Me with 1% battery" onChange={e=>headline(e.target.value)}/></label>
        <label>Punchline<input value={line} maxLength={100} placeholder="Still opening one more tab" onChange={e=>punchline(e.target.value)}/></label>
        <div className="segments type-styles">{styles.map(s=><button key={s} aria-pressed={style===s} onClick={()=>setStyle(s)}>{s}</button>)}</div>
        <div className="slider-pair"><label>Text size<input type="range" min="46" max="137" value={size} onChange={e=>font(Number(e.target.value))}/></label>
          <label>Height<input type="range" min="-140" max="135" value={pos} onChange={e=>move(Number(e.target.value))}/></label></div>
        {hasVideo&&!face&&<div className="line wrap"><label>Length · {seconds}s<input type="range" min=".5" max="15" step=".5" value={seconds} onChange={e=>duration(Number(e.target.value))}/></label>
          {isVideo(mine.path)&&<label><input type="checkbox" checked={voice} onChange={e=>audio(e.target.checked)}/> Keep my audio</label>}</div>}
        <div className="line wrap"><button className="primary save-png" disabled={busy||!ready} onClick={()=>void save(false)}><FileImage/>Save PNG</button>
          {hasVideo&&!face&&<button className="primary save-movie" disabled={busy||!ready} onClick={()=>void save(true)}><Clapperboard/>Save MP4</button>}</div>
        {saved?<div className="saved-meme"><small title={saved}><Check/>{fileName(saved)}</small>
          <button className="soft" onClick={()=>insert(saved)}>Add to footage tray</button></div>:
          <small>Saved in In Processing / Hey Nerd Edits / Memes. Supporting clips in the editor play muted.</small>}
        <details onToggle={e=>togglePicker(e.currentTarget.open)}><summary>My memes</summary>
          <input type="search" aria-label="Search memes" value={query} onChange={e=>search(e.target.value)} placeholder="Search local reactions"/>
          {pickerOpen&&<div className="meme-picker">{filtered.slice(0,12).map(i=><div className="saved-shot" key={i.path}>
            <Thumb item={i}/><span title={i.name}>{i.name}</span>
            <button disabled={busy} onClick={()=>own({path:i.path,at:0})}>My shot</button>
            <button disabled={busy} onClick={()=>{template({path:i.path,at:0});if(!face)layoutTo('Split')}}>Reference</button>
          </div>)}{!filtered.length&&<small>No matches. Save a meme here or choose a photo above.</small>}</div>}
        </details>
      </fieldset>
    </div>
    {ask&&<Modal title="Send two frames to Gemini?" close={()=>confirm(false)}>
      <div className="note-form">
        <div className="sent-pair"><img src={first?.img?.src} alt="Your selected frame"/><img src={second?.img?.src} alt="Reference frame"/></div>
        <p>These two stills and the portrait instructions go to Google. Use images you have permission to edit. This request can cost money on your API account.</p>
        <KeyField keys={keys}/><label>Image model<input value={model} onChange={e=>modelTo(e.target.value)}/></label>
        <div className="line"><button onClick={()=>confirm(false)}>Stay local</button><button className="primary" disabled={!keys.key.trim()||!model.trim()||busy} onClick={()=>void aiPortrait()}>Send and generate</button></div>
      </div>
    </Modal>}
  </div>
}
