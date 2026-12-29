import {useEffect,useState,useRef,useMemo,type ReactNode} from 'react'
import {invoke,convertFileSrc} from '@tauri-apps/api/core'
import {ArrowDown,ArrowUp,Check,ChevronLeft,Clapperboard,Copy,ImagePlus,Layers,Music,Pause,Play,RotateCcw,Save,Trash2,Type,Undo2,Redo2} from 'lucide-react'
import {bind,canvas,defaultDesign,fonts,makeLayer,paintLayer,palettes,point,rasterize,shapes,swatchStyle,takePictures,withTemporaryArt,type Artwork,type Design,type Layer,type Sound,type Task} from './artwork'
import {clock,duration,toSource,toEdited,type Clip,type Edit} from './edit'
import {localDay,newIdea,updateLibrary,type DeskProps} from './library'
import {drafts,useDraft} from './drafts'
import {Modal} from './Desk'

type Props=DeskProps & {clip:Clip;edit:Edit;task:Task;active:boolean;trials:boolean;change:(e:Edit)=>void;pending:(p:boolean)=>void}
type Change=(d:Partial<Design>)=>void
export function Slider({name,value,set,min=0,max=100,unit='%',step=1}:{name:string;value:number;set:(n:number)=>void;min?:number;max?:number;unit?:string;step?:number}){
  return <label className="d-slider"><span>{name}<output>{value}{unit}</output></span><input type="range" min={min} max={max} step={step} value={value} onChange={e=>set(+e.target.value)}/></label>
}

export function Choose<T extends string>({values,value,on,label}:{values:readonly T[];value:T;on:(s:T)=>void;label:string}){
  return <div className="pills" role="group" aria-label={label}>{values.map(v=><button type="button" key={v} aria-pressed={v===value} onClick={()=>on(v)}>{v}</button>)}</div>
}

export function Colours({value,set,label='Text colour'}:{value:string;set:(s:string)=>void;label?:string}){
  const [draft,write]=useState(value)
  useEffect(()=>write(value),[value])
  function confirm(){
    if(/^#?[a-f0-9]{6}$/i.test(draft))set('#'+draft.replace('#',''))
    else write(value)
  }
  return <div className="paint">
    <label>{label}<input aria-label={label} type="color" value={value} onChange={e=>set(e.target.value)}/><input aria-label={label+' hex'} maxLength={7} value={draft} onChange={e=>write(e.target.value)} onBlur={confirm} onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur()}}/></label>
    <div>{palettes.map(c=><button key={c} title={c} aria-label={c} aria-pressed={value.toUpperCase()===c} onClick={()=>set(c)} style={{background:c}}/>)}</div>
  </div>
}

function TextStyle({data,set}:{data:Artwork;set:(a:Partial<Artwork>)=>void}){
  return <>
    <label>On-screen text<textarea maxLength={300} rows={3} value={data.copy} onChange={e=>set({copy:e.target.value})}/></label>
    <Choose label="Text style" values={['Clean','Marker','Slate','Outline'] as const} value={data.style} on={style=>set({style})}/>
    <Choose label="Typeface" values={Object.keys(fonts) as Artwork['family'][]} value={data.family} on={family=>set({family})}/>
    <div className="line wrap"><Choose label="Alignment" values={['left','center','right'] as const} value={data.align} on={align=>set({align})}/><button className="soft" aria-pressed={data.bold} onClick={()=>set({bold:!data.bold})}>{data.bold?'Bold':'Regular'}</button></div>
    <Slider name="Size" value={data.size} set={size=>set({size})} min={18} max={160} unit=" px"/>
    <Colours value={data.ink} set={ink=>set({ink})}/>
    {data.style!=='Clean'&&<label className="row-label">Backing colour<input type="color" value={data.backdrop} onChange={e=>set({backdrop:e.target.value})}/></label>}
  </>
}

function SoundPanel({d,patch,p}:{d:Design;patch:Change;p:Props}){
  const [query,search]=useState('')
  const [url,setUrl]=useState('')
  const audio=useRef<HTMLAudioElement>(null)
  const tracks=p.desk.library?.tracks||[]
  const selected=d.audio
  const frames=p.clip.frames-duration(p.edit.cuts)
  const delay=selected?.delay||0
  useEffect(()=>{
    let active=true
    setUrl('')
    if(selected)invoke<string>('sound_path',{id:selected.id}).then(x=>{if(active)setUrl(convertFileSrc(x))}).catch(e=>p.notify(String(e)))
    return ()=>{active=false}
  },[selected?.id])
  useEffect(()=>{
    if(!p.active||p.busy)audio.current?.pause()
  },[p.active,p.busy])
  useEffect(()=>{
    if(audio.current&&selected&&audio.current.readyState>0){
      audio.current.volume=selected.gain/100
      if(audio.current.paused)audio.current.currentTime=selected.offset/30
    }
  },[selected?.offset,selected?.gain])
  async function pick(){
    const item=await p.task('Choosing local audio',()=>invoke<Sound|null>('import_sound'))
    if(item){
      patch({audio:item})
      await updateLibrary(p,{tracks:[item,...tracks.filter(s=>s.id!==item.id)].slice(0,250)})
    }
  }
  return <>
    <h2>Sound mix</h2>
    {p.clip.audio&&<>
      <Slider name="Original audio" value={d.voice} set={voice=>patch({voice})} max={150}/>
      <label className="row-label"><input type="checkbox" checked={!!d.polish} onChange={e=>patch({polish:e.target.checked})}/>Level speech</label>
      <small>Reduce low rumble and smooth loud peaks on the main recording. Use Render preview to listen to the mix.</small>
    </>}
    <button className="soft" onClick={pick} disabled={p.busy}><Music/>Import local audio</button>
    <small>Use audio you have permission to edit. Choose where the sound begins in the track and on the edited timeline.</small>
    {!!tracks.length&&<><input placeholder="Search imported sounds" value={query} onChange={e=>search(e.target.value)}/>
      <div className="sound-library">{tracks.filter(s=>s.name.toLowerCase().includes(query.toLowerCase())).map(t=><button key={t.id} aria-pressed={selected?.id===t.id} onClick={()=>patch({audio:t})}>{t.name}<small>{clock(t.length)}</small></button>)}</div></>}
    {selected&&<>
      <strong>{selected.name}</strong>
      {url&&<audio ref={audio} src={url} controls preload="metadata" onLoadedMetadata={e=>{e.currentTarget.currentTime=selected.offset/30;e.currentTarget.volume=selected.gain/100}}/>}
      <Slider name="Track volume" value={selected.gain} set={gain=>patch({audio:{...selected,gain}})}/>
      <Slider name="Start in track" value={+(selected.offset/30).toFixed(2)} set={s=>patch({audio:{...selected,offset:Math.min(selected.length-1,Math.round(s*30))}})} max={(selected.length-1)/30} step={.1} unit=" s"/>
      <Slider name="Start in edit" value={+(Math.min(delay,frames-1)/30).toFixed(2)} max={(frames-1)/30} step={.1} unit=" s" set={s=>patch({audio:{...selected,delay:Math.min(frames-1,Math.round(s*30))}})}/>
      {delay>=frames&&<small>These cuts moved the track past the end. Choose a new start time to hear it.</small>}
      <Slider name="Fade in and out" value={+((selected.fade||0)/30).toFixed(1)} min={0} max={4} step={.1} unit=" s" set={s=>patch({audio:{...selected,fade:Math.round(s*30)}})}/>
      <small>The audio player previews the track by itself. Fades shorten automatically for brief sounds.</small>
      <button onClick={()=>patch({audio:null})}>Remove from mix</button>
    </>}
  </>
}

function FramePanel({d,patch}:{d:Design;patch:Change}){
  return <>
    <h2>Frame &amp; colour</h2>
    <Choose label="Output shape" values={['9:16','4:5','1:1','16:9'] as const} value={d.ratio} on={ratio=>patch({ratio,layers:d.layers.map(l=>({...l,art:''}))})}/>
    <Choose label="Fit" values={['cover','contain'] as const} value={d.fit} on={fit=>patch({fit})}/>
    <label className="row-label"><input type="checkbox" checked={d.mirror} onChange={e=>patch({mirror:e.target.checked})}/>Mirror footage before lettering</label>
    <Slider name="Zoom" min={100} max={160} value={d.zoom} set={zoom=>patch({zoom})}/>
    <Slider name="Brightness" min={-30} max={30} value={d.exposure} set={exposure=>patch({exposure})}/>
    <Slider name="Contrast" min={60} max={150} value={d.contrast} set={contrast=>patch({contrast})}/>
    <Slider name="Saturation" max={180} value={d.saturation} set={saturation=>patch({saturation})}/>
    <button className="soft" onClick={()=>patch({zoom:100,mirror:false,exposure:0,contrast:100,saturation:100})}><RotateCcw/>Reset adjustments</button>
  </>
}

type Variant={name:string;settings:Partial<Design>}
const variations:Variant[]=[
  {name:'Current cut',settings:{}},
  {name:'Closer',settings:{zoom:111}},
  {name:'Soft light',settings:{exposure:5,contrast:94,saturation:90}},
  {name:'Low colour',settings:{saturation:40,contrast:108}},
  {name:'Deep contrast',settings:{zoom:104,contrast:119,exposure:-2}},
  {name:'Reverse angle',settings:{mirror:true,zoom:103}},
  {name:'Bright portrait',settings:{zoom:114,exposure:6,contrast:104}},
  {name:'Ink',settings:{contrast:120,saturation:0}},
  {name:'Bold colour',settings:{saturation:132,contrast:105}},
  {name:'Tight crop',settings:{zoom:124,contrast:108}},
  {name:'Soft mirror',settings:{mirror:true,saturation:85,zoom:108}},
  {name:'Silver',settings:{saturation:0,zoom:116,contrast:92,exposure:4}},
]
function variant(base:Design,index:number):Design{
  const settings=variations[index].settings
  return {...base,...settings,mirror:settings.mirror?!base.mirror:base.mirror}
}
function openingVersion(base:Design,copy:string,length:number):Design{
  const layer=makeLayer('text',copy)
  layer.end=length
  layer.data={...layer.data,y:28,style:'Slate',size:66,backdrop:'#143933'}
  return {...base,layers:[...base.layers,layer]}
}
function score(d:Design){
  const safe=d.layers.every(l=>l.data.y>10&&l.data.y<80&&l.data.x>10&&l.data.x<90)
  return 45+Number(d.ratio==='9:16')*15+Number(safe)*15+Number(d.zoom<=115)*10+Number(d.contrast<=115&&d.saturation<=120)*10+Number(!d.mirror)*5
}

export function Finish(p:Props){
  const {clip,edit,busy,task,go,change,notify,trials,active}=p
  const [d,set]=useState<Design>(edit.design||defaultDesign)
  const [index,select]=useState(0)
  const [section,tab]=useState<'Layers'|'Frame'|'Sound'|'Saved'>('Layers')
  const [safety,safe]=useState(true)
  const [at,seek]=useState(0)
  const [playing,play]=useState(false)
  const [chosen,mark]=useState([0])
  const [version,choose]=useState(0)
  const [comparison,compare]=useState<'Looks'|'Opening lines'>('Looks')
  const saved=p.desk.library?.trials?.[clip.fingerprint]
  const savedOpenings=typeof saved?.intro==='string'&&Number.isFinite(saved.introTime)&&saved.introTime>=.5&&saved.introTime<=8?saved:{intro:'',introTime:3}
  const [opening,setOpening,discardOpening,openingDirty]=useDraft(drafts.Trials,savedOpenings)
  const {intro,introTime}=opening
  const [before,compareBefore]=useState(false)
  const pooled=useMemo(()=>Array.from(new Set([...(p.desk.library?.hooks||[]),...p.desk.ideas.flatMap(i=>i.hooks.split('\n'))]
    .map(s=>s.trim()).filter(line=>line.length>0&&line.length<=140))).slice(0,12),[p.desk.library?.hooks,p.desk.ideas])
  const openers=useMemo(()=>Array.from(new Set(intro.split(/\n+/).map(s=>s.trim()).filter(Boolean))),[intro])
  const openings=trials&&comparison==='Opening lines'
  const variants=openings?openers.slice(0,12).map((name,i)=>({name:'Opening '+(i+1),line:name})):variations
  function resetChoices(){
    choose(0);mark([0]);cursor(0);output(undefined);report('');compareBefore(false)
  }
  function setLines(text:string){
    setOpening({...opening,intro:text});resetChoices()
  }
  async function saveOpenings(){
    const trials={...p.desk.library?.trials,[clip.fingerprint]:opening}
    if(await updateLibrary(p,{trials}))discardOpening()
  }
  const [preview,watch]=useState('')
  const [history,record]=useState<Design[]>([])
  const [future,next]=useState<Design[]>([])
  const [name,title]=useState('')
  const [message,report]=useState('')
  const [problem,fail]=useState('')
  const [result,output]=useState<{files:string[];skipped:number;dir:string}>()
  const [modified,editFlag]=useState(false)
  const [startDay,date]=useState(localDay())
  const vid=useRef<HTMLVideoElement>(null),surface=useRef<HTMLCanvasElement>(null)
  const drag=useRef<Design|null>(null)
  const frames=clip.frames-duration(edit.cuts)
  const layer=d.layers[index]
  const openingLength=Math.min(frames,Math.round(30*introTime))
  const issue=openings?d.layers.length>=12?'Remove one layer before adding an opening.':!openers.length?'Add an opening line below.':openers.length>12||openers.some(s=>s.length>140)?'Use up to 12 lines, each 140 characters or fewer.':'':''
  const look=useMemo(()=>!trials?d:!openings?variant(d,version):issue?d:openingVersion(d,openers[version]??openers[0],openingLength),
    [trials,d,version,openings,issue,openers,openingLength])
  const [w,h]=shapes[look.ratio]
  const looks=(p.desk.library?.looks||[]).filter(s=>s.key===clip.fingerprint)
  function dirty(value:boolean){editFlag(value);p.pending(value)}
  function reset(value:Design){set(value);record([]);next([]);select(0);dirty(false);output(undefined)}
  useEffect(()=>{reset(edit.design||defaultDesign())},[edit.design])
  useEffect(()=>{
    if(openings&&openers.length&&(version>=openers.length||chosen.some(i=>i>=openers.length)))resetChoices()
  },[openings,openers])
  useEffect(()=>{vid.current?.pause();play(false);watch('');compareBefore(false)},[active,trials])
  useEffect(()=>{if(busy)vid.current?.pause()},[busy])
  useEffect(()=>{
    const video=vid.current
    if(!video||!active||!playing)return
    let tick=0
    const update=()=>{
      if(!video.seeking&&!video.paused){
        const original=Math.floor(video.currentTime*30+0.001)
        const position=toEdited(original,edit.cuts)
        if(position>=frames){video.pause();seek(frames-1);return}
        const next=toSource(position,edit.cuts)
        if(next>original)video.currentTime=next/30
        seek(position)
      }
      tick=requestAnimationFrame(update)
    }
    tick=requestAnimationFrame(update)
    return ()=>cancelAnimationFrame(tick)
  },[playing,active,frames,edit.cuts])
  function playDraft(){
    const video=vid.current
    if(!video)return
    if(!video.paused){video.pause();return}
    if(at>=frames-1||video.ended)cursor(0)
    void video.play().catch(e=>{if(e.name!=='AbortError')fail('The draft could not play. Use Render preview.')})
  }
  useEffect(()=>{if(at>=frames)seek(frames-1)},[frames])
  function patch(part:Partial<Design>,checkpoint=true){
    if(checkpoint)record(items=>[...items.slice(-49),d])
    set(prev=>({...prev,...part}));dirty(true);next([]);output(undefined);report('')
  }
  function layerPatch(part:Partial<Layer>){
    patch({layers:d.layers.map((l,i)=>i===index?{...l,...part}:l)})
  }
  function dataPatch(part:Partial<Artwork>){
    if(layer)layerPatch({data:{...layer.data,...part},art:''})
  }
  function move(e:React.PointerEvent<HTMLCanvasElement>){
    if(!drag.current||!layer)return
    const [x,y]=point(e)
    patch({layers:d.layers.map((l,i)=>i===index?{...l,art:'',data:{...l.data,x,y}}:l)},false)
  }
  function cursor(frame:number){
    const newTime=bind(frame,0,frames-1)
    seek(newTime)
    if(vid.current){vid.current.pause();vid.current.currentTime=toSource(newTime,edit.cuts)/30}
  }
  async function insert(kind:Artwork['kind'],copy=''){
    if(d.layers.length>=12)return
    const image=kind==='photo'?await task('Choosing a picture',async()=>(await takePictures(false))[0]):undefined
    if(kind==='photo'&&!image)return
    const item=makeLayer(kind,copy,image)
    item.start=at
    select(d.layers.length);tab('Layers');patch({layers:[...d.layers,item]})
  }
  function order(step:number){
    const layers=d.layers.slice()
    layers.splice(index,1);layers.splice(index+step,0,layer)
    select(index+step);patch({layers})
  }
  // During playback, rebuild the full-size overlay only at layer boundaries.
  const visible=look.layers.reduce((bits,l,i)=>l.start<=at&&(l.end??frames)>at?bits|(1<<i):bits,0)
  useEffect(()=>{
    if(!active||!surface.current)return
    let live=true
    const g=canvas(w,h)
    const current=surface.current
    async function paint(){
      for(let i=0;i<look.layers.length;i++)if(visible&(1<<i)){if(!live)return;await paintLayer(g,look.layers[i].data)}
      if(!live)return
      const target=current.getContext('2d')!
      target.clearRect(0,0,w,h);target.drawImage(g.canvas,0,0)
      fail('')
    }
    void paint().catch(e=>{if(live)fail(String(e))})
    return ()=>{live=false}
  },[look.layers,visible,active,w,h])
  async function apply(base=d){
    const ready=await task('Preparing editable layers',()=>rasterize(base,frames))
    if(!ready)return
    change({...edit,design:ready});reset(ready);go('Editor')
    notify('Design applied. Choose Edited for the rendered result or Save project to keep editing later.')
  }
  async function testView(){
    vid.current?.pause()
    const uri=await task('Rendering preview',()=>withTemporaryArt(async()=>{
      const design=await rasterize(look,frames,true)
      return invoke<string>('trial_preview',{id:clip.id,edit:{...edit,design}})
    }))
    if(uri)watch(convertFileSrc(uri))
  }
  async function snapshot(){
    const design=await task('Saving the look',()=>rasterize(d,frames))
    if(!design)return
    const old=p.desk.library?.looks||[]
    const saved={key:clip.fingerprint,name:name.trim()||'Look '+(looks.length+1),created:new Date().toISOString(),design}
    if(await updateLibrary(p,{looks:[saved,...old]})){title('');report('Saved with this recording.')}
  }
  async function batch(){
    if(!chosen.length)return
    output(undefined)
    const result=await task('Preparing trial versions',()=>withTemporaryArt(async()=>{
      const base=await rasterize(d,frames,true)
      const versions=[]
      for(const i of chosen) {
        const design=openings?await rasterize(openingVersion(base,openers[i],openingLength),frames,true):variant(base,i)
        versions.push({number:i+1,design})
      }
      return invoke<{files:string[];skipped:number;dir:string}>('export_trials',{id:clip.id,edit:{...edit,design:undefined},versions})
    }))
    if(result)output(result)
  }
  async function schedule(){
    if(!chosen.length||!startDay)return
    const items=chosen.map((i,j)=>{
      const day=new Date(startDay+'T12:00:00');day.setDate(day.getDate()+j)
      return {...newIdea(clip.name+' · v'+(i+1)+' · '+variants[i].name,'Trial reels'),date:localDay(day),status:'Planned',hooks:openings?openers[i]:'',angle:'Review the exported version before posting.'}
    }).filter(i=>!p.desk.ideas.some(old=>old.topic===i.topic&&old.date===i.date))
    if(!items.length)return report('Those versions are already on the calendar.')
    if(await p.save({...p.desk,ideas:[...items,...p.desk.ideas]}))go('Calendar')
  }
  if(!active)return null
  const limits=layer&&((layer.end??frames)>frames||layer.start>=frames||(layer.end??frames)<=layer.start)
  const timing=(field:'start'|'end')=><label>{field==='start'?'In':'Out'} · seconds
    <input type="number" min="0" max={frames/30} step="any" value={+((layer[field]??frames)/30).toFixed(3)} onChange={e=>layerPatch({[field]:Math.round(+e.target.value*30)})}/>
    <button className="soft" onClick={()=>layerPatch({[field]:field==='start'?at:at+1})}>Mark here</button></label>
  const badgeOptions=['1%','01 / 03','HOW IT WORKS','ACT I','DAY 01','↗']
  return <div className="sheet finisher">
    <div className="section-heading wrap"><button className="soft" onClick={()=>go('Editor')}><ChevronLeft/>Timeline</button><h2>{trials?'Trial reels':'Design your reel'}</h2><small>{clip.name}{modified?' · Unapplied changes':''}</small>
      <button className="soft" disabled={busy||!!issue} onClick={testView}><Play/>Render preview</button>
      <button className="primary" disabled={busy||!!issue} onClick={()=>void apply(look)}><Check/>{trials?'Use this version':'Apply to edit'}</button>
    </div>
    <div className="work-pair">
      <section className="panel picture-desk">
        <div className="line wrap"><strong>{before?'Unstyled source':trials&&variants[version]?'v'+(version+1)+' · '+variants[version].name:'Composition'}</strong><button className="soft" aria-pressed={safety} onClick={()=>safe(!safety)}>Safe area {safety?'on':'off'}</button></div>
        <div className="frame-stage" style={{aspectRatio:w+'/'+h,width:'min(100%, '+(w/h*51)+'vh)'}}>
          <video ref={vid} src={convertFileSrc(clip.proxy)} muted playsInline style={before?{objectFit:'contain'}:swatchStyle(look)} onLoadedMetadata={()=>cursor(at)} onPlay={()=>play(true)} onPause={()=>play(false)} onEnded={()=>{play(false);seek(frames-1)}}/>
          <canvas hidden={before} ref={surface} width={w} height={h} className={layer&&!trials?'draggable':''}
            onPointerDown={e=>{if(!layer||trials||busy)return;vid.current?.pause();drag.current=d;record(items=>[...items.slice(-49),d]);e.currentTarget.setPointerCapture(e.pointerId);move(e)}}
            onPointerMove={move} onLostPointerCapture={()=>drag.current=null}/>
          {safety&&!before&&<i className="safe-bounds"/>}
        </div>
        <div className="line"><button type="button" className="play-draft" aria-label={playing?'Pause draft':'Play silent draft'} disabled={busy} onClick={playDraft}>{playing?<Pause/>:<Play/>}</button><small>{clock(at)}</small><input aria-label="Edited frame" type="range" min="0" max={frames-1} value={at} onChange={e=>cursor(+e.target.value)}/><small>{clock(frames)}</small></div>
        <div className="line wrap">
          <button className="soft" aria-pressed={before} onClick={()=>compareBefore(!before)}>{before?'Show my design':'Compare original'}</button>
          <button onClick={()=>go('Captions')}>Captions<ArrowUp/></button>
        </div>
        <small>{w} × {h} · Drag to place the selected layer. This silent draft skips cuts on the main recording. Render preview adds masks, cutaways, audio and captions.</small>
        {!trials&&<div className="line wrap">
          <button className="soft" title="Undo design change" disabled={!history.length} onClick={()=>{set(history.at(-1)!);record(history.slice(0,-1));next([d,...future]);dirty(true);select(0)}}><Undo2/>Undo</button>
          <button className="soft" title="Redo design change" disabled={!future.length} onClick={()=>{set(future[0]);next(future.slice(1));record([...history,d]);dirty(true);select(0)}}><Redo2/>Redo</button>
          <button onClick={()=>reset(edit.design||defaultDesign())}>Revert draft</button>
          <button className="soft" onClick={()=>go('Trials')}>Trial reels</button>
        </div>}
        {edit.design&&!trials&&<button onClick={()=>{change({...edit,design:undefined});reset(defaultDesign());go('Editor')}}>Remove design from edit</button>}
        {(problem||message)&&<p role="status">{problem||message}</p>}
      </section>
      {trials?<section className="panel field-guide">
        <Choose label="Compare versions" values={['Looks','Opening lines'] as const} value={comparison} on={v=>{
          compare(v);resetChoices()
        }}/>
        {openingDirty&&!openings&&<button className="soft" onClick={()=>{compare('Opening lines');resetChoices()}}>Review unsaved opening lines</button>}
        {openings&&<div className="field-guide" inert={busy}>
          <label>Opening text, one per line<textarea rows={4} maxLength={2200} placeholder="Write up to 12 alternate openings" value={intro} onChange={e=>setLines(e.target.value)}/></label>
          <div className="line wrap">
            {pooled.length>0&&<button className="soft" disabled={openers.length>=12||openers.some(s=>s.length>140)} onClick={()=>setLines(Array.from(new Set([...openers,...pooled])).slice(0,12).join('\n'))}>Add from Hook bank</button>}
            <button disabled={busy||!!issue} onClick={()=>updateLibrary(p,{hooks:Array.from(new Set([...openers,...(p.desk.library?.hooks||[])]))})}><Save/>Keep lines in Hook bank</button>
          </div>
          <Slider name="Opening duration" unit=" s" min={.5} max={8} step={.5} value={introTime} set={v=>{setOpening({...opening,introTime:v});output(undefined)}}/>
          <div className="line wrap">
            <button className="primary" disabled={busy||!openingDirty} onClick={saveOpenings}><Save/>Save openings</button>
            {openingDirty&&<button disabled={busy} onClick={()=>{discardOpening();resetChoices()}}>Discard draft</button>}
          </div>
          <small>Save openings keeps the text and duration on this computer for this recording. Each line appears for up to {introTime} seconds. Repeated lines are grouped.</small>
          {issue&&<small role="status">{issue}</small>}
        </div>}
        <div className="line wrap"><h2>{variants.length} variations</h2>
          {!!variants.length&&<button className="soft" onClick={()=>mark(chosen.length===variants.length?[]:variants.map((_,i)=>i))}>{chosen.length===variants.length?'Clear selection':'Select all'}</button>}</div>
        <small>Click a card to preview it. Tick versions for export. The layout score checks vertical fit, placement, zoom, colour range and mirroring. It does not predict views.</small>
        <div className="versions">{variants.map((v,i)=>{
          const settings=openings?d:variant(d,i)
          return <div key={v.name} className={version===i?'variant selected':'variant'}>
            <button aria-pressed={version===i} onClick={()=>{choose(i);compareBefore(false);if(openings)cursor(0)}}>
              <span className="variant-thumb">{clip.poster?<img src={convertFileSrc(clip.poster)} style={swatchStyle(settings)}/>:<Clapperboard/>}</span>
              <strong>v{i+1} · {v.name}</strong>{openings?<small>{openers[i]}</small>:<small>Layout {score(settings)}/100</small>}
            </button>
            <input type="checkbox" aria-label={'Include v'+(i+1)} checked={chosen.includes(i)} onChange={e=>mark(e.target.checked?[...chosen,i].sort((a,b)=>a-b):chosen.filter(n=>n!==i))}/>
          </div>
        })}</div>
        <div className="line wrap"><button className="soft" disabled={busy||!!issue} onClick={()=>{patch(look);select(openings?look.layers.length-1:0);tab('Layers');go('Design')}}>Edit selected version</button>
          <button className="primary" disabled={busy||!!issue||!chosen.length} onClick={batch}>Export {chosen.length} MP4{chosen.length===1?'':'s'}</button></div>
        {result&&<><p className="selectable">{result.files.length} new MP4{result.files.length===1?'':'s'} · {result.skipped} duplicate{result.skipped===1?'':'s'} skipped<br/>{result.dir}</p>
          <button className="soft" onClick={()=>invoke('open_location',{location:'trials'}).catch(e=>report(String(e)))}>Open Trial reels folder</button></>}
        <label>Plan one version per day, starting<input type="date" value={startDay} onChange={e=>date(e.target.value)}/></label>
        <button className="soft" disabled={busy||!!issue||!chosen.length||!startDay} onClick={schedule}>Add selected to local calendar</button>
      </section>:<section className="panel field-guide layers-editor">
        <Choose label="Design controls" values={['Layers','Frame','Sound','Saved'] as const} value={section} on={tab}/>
        {section==='Frame'&&<FramePanel d={d} patch={patch}/>}
        {section==='Sound'&&<SoundPanel d={d} patch={patch} p={p}/>}
        {section==='Saved'&&<>
          <h2>Looks for this recording</h2><small>Keep any number of compositions while you try alternate openings. The cut list stays with your project.</small>
          <div className="line"><input maxLength={80} placeholder="Name this version" value={name} onChange={e=>title(e.target.value)}/><button className="primary" disabled={busy} onClick={snapshot}><Save/>Save</button></div>
          {looks.map(s=><button className="soft" key={s.created} onClick={()=>{patch(s.design);select(0);tab('Layers')}}>{s.name} · {new Date(s.created).toLocaleString()}</button>)}
        </>}
        {section==='Layers'&&<>
          <div className="line wrap add-layer">{([['text',<Type/>,'Text'],['photo',<ImagePlus/>,'Photo'],['badge',<Layers/>,'Badge']] as [Artwork['kind'],ReactNode,string][]).map(([kind,icon,name])=>
            <button className="soft" key={kind} disabled={busy||d.layers.length>=12} onClick={()=>void insert(kind,kind==='text'?'Your headline':kind==='badge'?'1%':'')}>{icon}{name}</button>)}</div>
          <div className="layer-list">{d.layers.map((l,i)=><button key={i} aria-pressed={i===index} onClick={()=>{select(i);cursor(l.start)}}>{i+1} · {l.data.copy||l.data.kind}</button>)}</div>
          {!layer?<><h2>Add your first layer</h2><p>Choose text, a local picture, or a badge. New layers start at the frame you select on the left. Later layers sit on top.</p></>:<>
            <div className="line wrap">
              <button aria-label="Move above" disabled={index===d.layers.length-1} onClick={()=>order(1)}><ArrowUp/></button>
              <button aria-label="Move below" disabled={!index} onClick={()=>order(-1)}><ArrowDown/></button>
              <button aria-label="Duplicate layer" disabled={d.layers.length>=12} onClick={()=>{patch({layers:[...d.layers,{...layer,art:'',data:{...layer.data,y:bind(layer.data.y+8,0,100)}}]});select(d.layers.length)}}><Copy/></button>
              <button onClick={()=>{patch({layers:d.layers.filter((_,i)=>i!==index)});select(Math.max(0,index-1))}}><Trash2/>Remove</button>
            </div>
            {layer.data.kind==='badge'&&<div className="pills">{badgeOptions.map(b=><button key={b} onClick={()=>dataPatch({copy:b})}>{b}</button>)}</div>}
            {layer.data.kind!=='photo'?<TextStyle data={layer.data} set={dataPatch}/>:<button className="soft" onClick={async()=>{const [source]=await task('Choose a replacement',()=>takePictures(false))||[];if(source)dataPatch({source})}}>Replace photo</button>}
            <Slider name="Width" value={layer.data.width} set={width=>dataPatch({width})} min={8}/>
            <div className="duo"><Slider name="Across" value={layer.data.x} set={x=>dataPatch({x})}/><Slider name="Down" value={layer.data.y} set={y=>dataPatch({y})}/></div>
            <div className="duo">{timing('start')}{timing('end')}</div>
            {limits&&<small role="alert">Set times inside the edited video. Out must follow In.</small>}
            <button className="soft" onClick={()=>layerPatch({start:0,end:null})}>Show for entire edit</button>
          </>}
        </>}
      </section>}
    </div>
    {preview&&<Modal title="Rendered preview" close={()=>watch('')}><video className="result-player" controls autoPlay src={preview}/></Modal>}
  </div>
}

