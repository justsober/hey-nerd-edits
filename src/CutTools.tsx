import { useEffect,useRef,useState } from 'react'
import { convertFileSrc,invoke } from '@tauri-apps/api/core'
import { ArrowRight, Check, CirclePlay, FolderOpen, Redo2, Save, Scissors, Trash2, Undo2, WandSparkles } from 'lucide-react'
import { type Clip, type Edit, type Mask, type Area, type Position, type Span, clock, presets, duration, seconds, plan } from './edit'
import type { Room } from './Desk'
import {CaptionControls} from './CaptionControls'

export type Purpose='Cut'|'Trim'|'Erase'|'Captions'
export type ToolProps={
  room:Purpose; clip?:Clip; edit?:Edit; busy:boolean; preset:keyof typeof presets; setPreset:(v:keyof typeof presets)=>void
  open:(sample:boolean)=>void; timeline:()=>void; preview:()=>void; go:(r:Room)=>void; change:(e:Edit|'undo'|'redo')=>void
  speechReady?:boolean; redo:boolean; save:()=>Promise<boolean>
  remove:(s:Span)=>void; undo:boolean; task:<T>(label:string,fn:()=>Promise<T>)=>Promise<T|undefined>
}
const names={Cut:'Video Cut',Trim:'Auto Trim',Erase:'Magic Eraser',Captions:'Captions'}
const hints={Captions:'Transcribe on this computer, write captions by hand or fix a phrase. Save a subtitle file or put text on the video.',Cut:'Cut a take by hand. Start with the entire recording or continue an existing timeline.',
 Trim:'Find quiet sections, compare presets and review the cuts before exporting.',
 Erase:'Clean up a spot in the picture or cut out a spoken mistake.'}

export function CutTools(p:ToolProps){
  const {clip,edit,room,open,busy,preset,setPreset,change,timeline}=p
  const trim=room==='Trim',erase=room==='Erase'||room==='Captions'
  const proposed=clip&&edit&&trim?plan(clip.peaks,{...edit,...presets[preset],manual_only:false}):null
  return <div className="sheet tool-room">
    <header className="page-title"><h1>{names[room]}</h1><p>{hints[room]}</p></header>
    {erase&&clip&&edit?<Cleanup {...p} key={clip.id+room} clip={clip} edit={edit}/>:<div className="tool-grid">
      <section className="panel field-guide">
        <h2>{clip?'Open recording':'Choose a recording'}</h2>
        {clip&&<><strong className="source-name">{clip.name}</strong><small>{clip.width} × {clip.height} · {clock(clip.frames)} · {edit?.cuts.length} {edit?.cuts.length===1?'cut':'cuts'}</small></>}
        {trim&&<>
          <div className="segments trim-level">{(Object.keys(presets) as (keyof typeof presets)[]).map(v=>
            <button key={v} aria-pressed={preset===v} onClick={()=>setPreset(v)}>{v}</button>)}</div>
          <p>{presets[preset].threshold} dB threshold · {seconds(presets[preset].gap)} minimum pause</p>
          {clip&&!clip.audio?<small>No audio track. You can still cut the video by hand.</small>:
            proposed&&<div className="estimate"><strong>{proposed.cuts.length} {proposed.cuts.length===1?'cut':'cuts'} · {seconds(duration(proposed.cuts))} removed</strong><small>Includes manual cuts and honours protected moments.</small></div>}
        </>}
        {clip&&<button className="primary apply-cuts" disabled={busy} onClick={()=>{if(proposed&&clip.audio)change(proposed);timeline()}}>{trim&&clip.audio?'Apply and review':'Open timeline'}<ArrowRight/></button>}
        <button className={clip?'soft import-tool':'primary import-tool'} disabled={busy} onClick={()=>open(false)}><FolderOpen/>{clip?'Open another recording':'Choose video or project'}</button>
        <button className="tool-example" disabled={busy} onClick={()=>open(true)}><CirclePlay/>Try the sample</button>
      </section>
      <section className="panel field-guide">
        <h2>{trim?'Auto Trim':room==='Captions'?'Your own words':erase?'Two ways to clean up':'On the timeline'}</h2>
        {trim?<><p><strong>Gentle</strong>Keep natural breaths and shorter thinking pauses.</p><p><strong>Balanced</strong>Start here for a normal talking-head recording.</p><p><strong>Tight</strong>Remove more pauses for a faster delivery.</p></>:
        room==='Captions'?<><p><strong>Offline transcript</strong>Choose your language and use the optional speech tools, or type your own captions.</p>
          <p><strong>Keep corrections</strong>Save the transcript with the project. An SRT stays editable. Enabling MP4 captions makes the words part of the picture.</p></>:
        erase?<><p><strong>Picture</strong>Draw a rectangle. Blend a small distraction or cover private information with solid black.</p><p><strong>Speech</strong>Mark the phrase yourself or select a word from an offline transcript. Preview before cutting.</p></>:
        <><p><strong>Select</strong>Drag across the waveform or mark the start and end with I and O.</p><p><strong>Cut or protect</strong>Press X to remove a range or P to keep a moment safe.</p><p><strong>Review</strong>Compare Original and Edited. Save a project or export an MP4.</p></>}
        <small>Drop a video here to get started. Your source file stays unchanged.</small>
      </section>
    </div>}
  </div>
}

function positionAt(path:Position[],at:number):Area|undefined {
  if(!path.length)return
  if(at<=path[0].frame)return path[0]
  const i=path.findIndex(k=>k.frame>=at)
  if(i<0)return path[path.length-1]
  const a=path[i-1],b=path[i]
  const t=(at-a.frame)/(b.frame-a.frame)
  const lerp=(k:keyof Area)=>Math.round(a[k]+(b[k]-a[k])*t)
  return {x:lerp('x'),y:lerp('y'),w:lerp('w'),h:lerp('h')}
}
function rect({x,y,w,h}:Area):Area{return {x,y,w,h}}
function Cleanup(p:ToolProps&{clip:Clip;edit:Edit}){
  const {clip,edit,busy,change,remove,undo,redo,preview,task,open,save,room}=p
  const [visual,mode]=useState(room!=='Captions'),[solid,fill]=useState(false)
  const [range,mark]=useState<Span>({start:0,end:clip.frames})
  const [box,select]=useState<Area>()
  const [path,points]=useState<Position[]>([])
  const [editing,editMask]=useState<number>()
  const [motionTip,hint]=useState('')
  const [at,update]=useState(0)
  const [playError,message]=useState('')
  const video=useRef<HTMLVideoElement>(null)
  const start=useRef<number[]|null>(null),stop=useRef<number|null>(null)
  const max=clip.frames, masks=edit.masks??[]
  // timeupdate alone can overshoot the selected word by a quarter second.
  useEffect(()=>{
    const v=video.current!
    let handle=0
    const watch=()=>{
      update(Math.min(max-1,Math.round(v.currentTime*30)))
      if(stop.current!==null&&v.currentTime*30>=stop.current){
        v.pause();stop.current=null
      }
      if(!v.paused)handle=requestAnimationFrame(watch)
    }
    const play=()=>{cancelAnimationFrame(handle);watch()}
    v.addEventListener('playing',play)
    return ()=>{cancelAnimationFrame(handle);v.removeEventListener('playing',play);v.pause()}
  },[])
  function play(){
    message('')
    void video.current?.play().catch(e=>{if(e.name!=='AbortError')message('Playback failed. Try seeking to another frame.')})
  }
  const valid=range.end>range.start&&range.start>=0&&range.end<=max
  const overlaps=edit.protected.some(p=>range.start<p.end&&p.start<range.end)
  const pos=(e:React.PointerEvent<HTMLDivElement>)=>{
    const r=e.currentTarget.getBoundingClientRect()
    return [Math.round(10000*Math.min(1,Math.max(0,(e.clientX-r.x)/r.width))),Math.round(10000*Math.min(1,Math.max(0,(e.clientY-r.y)/r.height)))]
  }
  function choose(s:Span){
    stop.current=null
    mark(s);update(s.start)
    if(video.current){video.current.pause();video.current.currentTime=s.start/30}
  }
  function jump(n:number){
    stop.current=null;update(n)
    if(video.current){video.current.pause();video.current.currentTime=n/30}
  }
  const guide=positionAt(path,at)
  const inside=valid&&at>=range.start&&at<range.end
  const large=!!box&&box.w>=100&&box.h>=100
  const outside=path.some(k=>k.frame<range.start||k.frame>=range.end)
  const canApply=valid&&(editing!==undefined||masks.length<32)&&(path.length?!box&&!outside:large)
  function keyHere(){
    if(!box||!inside||!large)return
    const retained=path.filter(k=>k.frame!==at)
    if(retained.length>=32){hint('Remove a point to add another.');return}
    points([...retained,{...rect(box),frame:at}].sort((a,b)=>a.frame-b.frame))
    select(undefined);hint('')
  }
  function reset(){editMask(undefined);points([]);select(undefined);hint('')}
  function editArea(m:Mask,i:number){
    choose({start:m.start,end:m.end});fill(m.solid);editMask(i);hint('')
    points(m.path||[]);select(m.path?.length?undefined:rect(m))
  }
  async function applyArea(){
    const area=box||path[0]
    if(!area||!canApply||busy)return
    const mask={...range,...rect(area),solid,path}
    const updated=editing===undefined?[...masks,mask]:masks.map((m,i)=>i===editing?mask:m)
    const count=await task('Checking motion intervals',()=>invoke<number>('validate_masks',{id:clip.id,masks:updated}))
    if(count===undefined)return
    change({...edit,masks:updated})
    reset()
    if(count>300)hint(count+' of 400 motion intervals used.')
  }
  async function follow(){
    if(!box||!inside||range.end-at<5||busy)return
    video.current?.pause()
    const end=Math.min(at+120,range.end)
    const data=await task('Looking for motion',()=>invoke<Position[]>('suggest_motion',{id:clip.id,key:{...rect(box),frame:at},end}))
    if(!data?.length)return
    const until=Math.min(end,data[data.length-1].frame+4)
    points(data);select(undefined);choose({start:at,end:until})
    hint((until<end?'Stopped early because the match became uncertain. ':'')+'Play this range. Redraw a box and set its position to correct drift.')
  }
  const boxStyle=(m:Area)=>({left:m.x/100+'%',top:m.y/100+'%',width:m.w/100+'%',height:m.h/100+'%'})
  return <div className="tool-grid cleanup">
    <section className="panel field-guide">
      <div className="line"><strong className="source-name">{clip.name}</strong><button disabled={busy} onClick={()=>open(false)}>Change video</button></div>
      <div className="clean-frame" style={{aspectRatio:clip.width+'/'+clip.height,width:'min(100%, '+(46*clip.width/clip.height)+'vh)'}}>
        <video ref={video} src={convertFileSrc(clip.proxy)} preload="auto" playsInline onTimeUpdate={e=>{
          const v=e.currentTarget
          update(Math.min(max-1,Math.round(v.currentTime*30)))
          if(stop.current!==null&&v.currentTime*30>=stop.current){v.pause();stop.current=null}
        }}/>
        {visual&&<div className="draw-area" onPointerDown={e=>{if(busy)return;video.current?.pause();start.current=pos(e);e.currentTarget.setPointerCapture(e.pointerId);select(undefined)}}
          onPointerMove={e=>{if(!start.current)return
            const [x,y]=start.current,[a,b]=pos(e)
            select({x:Math.min(x,a),y:Math.min(y,b),w:Math.abs(x-a),h:Math.abs(y-b)})}}
          onLostPointerCapture={()=>start.current=null}>
          {masks.map((m,i)=>i!==editing&&at>=m.start&&at<m.end?<i key={i} style={boxStyle(positionAt(m.path||[],at)||m)} className={m.solid?'blackout':'marked'}/>:null)}
          {guide&&inside&&<i className="guide-path" style={boxStyle(guide)}/>}
          {box&&<i style={boxStyle(box)}/>}
        </div>}
      </div>
      <input type="range" aria-label="Source position" min={0} max={max-1} value={at} onChange={e=>jump(+e.target.value)}/>
      <div className="line wrap"><button className="soft" onClick={()=>{const v=video.current!;stop.current=null;if(v.paused)play();else v.pause()}}><CirclePlay/>Play / pause</button><small>{clock(at)} / {clock(max)}</small></div>
      {playError&&<small role="alert">{playError}</small>}
      <small>These are guides over the original. Preview edit shows the rendered result. Review every frame of a privacy cover before sharing.</small>
    </section>
    <section className="panel field-guide">
      {room!=='Captions'&&<div className="segments eraser-modes"><button aria-pressed={visual} onClick={()=>mode(true)}>Picture</button><button aria-pressed={!visual} onClick={()=>mode(false)}>Speech</button></div>}
      {visual?<><div className="segments mask-style"><button aria-pressed={!solid} onClick={()=>fill(false)}>Blend</button><button aria-pressed={solid} onClick={()=>fill(true)}>Solid cover</button></div>
        <small>{solid?'Draw over the private detail and review the entire interval.':'Draw around a small distraction. Blend uses nearby pixels. For private details, use Solid cover.'}</small></>:
        <CaptionControls {...p} choose={choose} range={range} valid={valid}/>}
      <div className="shot-pair">{(['start','end'] as const).map((key,i)=><label key={key}>{i?'End':'Start'} (seconds)
        <input type="number" min="0" max={max/30} step="any" value={+(range[key]/30).toFixed(3)} onChange={e=>mark({...range,[key]:Math.round(+e.target.value*30)})}/>
        <button className="soft" onClick={()=>mark({...range,[key]:i?at+1:at})}>Set {key} here</button></label>)}</div>
      <div className="line wrap"><button disabled={!valid} onClick={()=>{choose(range);stop.current=range.end;play()}}>Play range</button>
        <button onClick={()=>mark({start:0,end:max})}>Entire clip</button></div>
      {!valid&&<small role="alert">Choose an end later than the start within this clip.</small>}
      {!visual&&overlaps&&<small role="alert">This includes a protected moment.</small>}
      {visual&&<div className="motion-controls">
        <div className="line wrap"><strong>{editing!==undefined?'Editing area '+(editing+1):'Motion'}</strong>
          {(box||path.length>0||editing!==undefined)&&<button disabled={busy} onClick={reset}>Cancel area</button>}</div>
        <small>For a fixed area, draw once and apply. For motion, draw at two or more times and set each position. The first and last boxes hold to the range edges.</small>
        <div className="line wrap">
          <button disabled={busy||!inside||!large} className="soft" onClick={keyHere}>{path.some(k=>k.frame===at)?'Update position':'Set position here'}</button>
          {!path.length&&<button disabled={busy||!large||!inside||range.end-at<5} className="soft" onClick={follow}>Suggest next 4 s</button>}
          {box&&path.length>0&&<button onClick={()=>select(undefined)}>Discard drawing</button>}
        </div>
        {!path.length&&<small>Suggest follows a distinct detail from the playhead for up to four seconds and shortens the range to the match. It can drift.</small>}
        {path.length>0&&<><div className="pills track-points">{path.map(k=><button disabled={busy} key={k.frame} aria-pressed={k.frame===at} onClick={()=>jump(k.frame)}>{clock(k.frame)}</button>)}</div>
          <div className="line wrap"><small>{path.length}/32 positions</small><button disabled={busy||!path.some(k=>k.frame===at)} onClick={()=>points(path.filter(k=>k.frame!==at))}>Remove point here</button></div>
          {box&&<small>Set this position or discard the new drawing before applying.</small>}
          {outside&&<button className="soft" disabled={busy||!valid} onClick={()=>points(path.filter(k=>k.frame>=range.start&&k.frame<range.end))}>Remove positions outside the range</button>}
        </>}
        {motionTip&&<small role="status">{motionTip}</small>}
        {!inside&&box&&<small>Move the playhead into the range to set a position.</small>}
      </div>}
      {visual?<button className="primary apply-mask" disabled={busy||!canApply} onClick={applyArea}><WandSparkles/>{editing!==undefined?'Update area':path.length?'Apply motion path':'Apply to area'}</button>:
      <button className="primary cut-speech" disabled={busy||!clip.audio||!valid||overlaps||range.end-range.start>=max||edit.cuts.some(c=>c.start<=range.start&&c.end>=range.end)} onClick={()=>{video.current?.pause();remove(range)}}><Scissors/>Cut selected speech</button>}
      {visual&&masks.length>=32&&<small>All 32 areas are in use. Remove one to draw another.</small>}
      {visual&&box&&(box.w<100||box.h<100)&&<small>Draw a larger area, at least 1% of the width and height.</small>}
      {visual&&masks.map((m,i)=><div className="line wrap" key={i}>
        <button disabled={busy} onClick={()=>choose({start:m.start,end:m.end})}>{m.solid?'Cover':'Blend'}{m.path?.length?' · motion':''} · {clock(m.start)} – {clock(m.end)}</button>
        <button disabled={busy} onClick={()=>editArea(m,i)}>Edit</button>
        <button disabled={busy} aria-label="Remove mask" onClick={()=>{reset();change({...edit,masks:masks.filter((_,j)=>i!==j)})}}><Trash2/></button></div>)}
      <div className="line wrap eraser-actions"><button aria-label="Undo cleanup" title="Undo" disabled={busy||!undo} onClick={()=>{reset();change('undo')}}><Undo2/></button>
        <button aria-label="Redo cleanup" title="Redo" disabled={busy||!redo} onClick={()=>{reset();change('redo')}}><Redo2/></button>
        <button disabled={busy} onClick={()=>{video.current?.pause();void save()}}><Save/>Save project</button>
        <button className="soft see-output" disabled={busy} onClick={()=>{video.current?.pause();preview()}}><Check/>Preview edit</button></div>
      <small>{edit.cuts.length} {edit.cuts.length===1?'cut':'cuts'} · {masks.length} {masks.length===1?'area':'areas'}. Preview your edit to export an MP4.</small>
    </section>
  </div>
}
