import {useEffect,useRef,useState} from 'react'
import {invoke} from '@tauri-apps/api/core'
import {ArrowLeft,ArrowRight,Copy,ImagePlus,Plus,Save,Trash2} from 'lucide-react'
import {canvas,crop,label,makeLayer,picture,point,savePixels,shapes,takePictures,withTemporaryArt,type Task} from './artwork'
import {Choose,Colours,Slider} from './Finish'
import type {Seed} from './Writing'
import {uid,updateLibrary,type DeskProps} from './library'

const templates=[
  {name:'Notebook',paper:'#f8f1de',ink:'#203e37',accent:'#eda365',x:50,y:39},
  {name:'Lower third',paper:'#211e28',ink:'#fff4db',accent:'#ea9367',x:50,y:72},
  {name:'Field notes',paper:'#183f3a',ink:'#e8f3d5',accent:'#bed582',x:50,y:23},
  {name:'Contact print',paper:'#f8e7d7',ink:'#593438',accent:'#a83d35',x:50,y:80},
  {name:'The number',paper:'#f6d171',ink:'#1c2837',accent:'#c25d3b',x:50,y:52},
  {name:'Night poster',paper:'#242032',ink:'#f9f3ff',accent:'#b0a3fa',x:50,y:50},
]
type Slide={
  template:number; headline:string;body:string;photo?:string;px:number;py:number;zoom:number
  paper:string;ink:string;x:number;y:number;size:number
}
export type SlideSet={id:string;title:string;caption:string;ratio:'3:4'|'4:5';pages:Slide[];signature:string;outline?:string}
function freshSlide(template=0,headline='',body=''):Slide{
  const {paper,ink,x,y}=templates[template]
  return {template,headline,body,px:50,py:50,zoom:100,paper,ink,x,y,size:85}
}
const make=(signature:string):SlideSet=>({id:uid(),title:'Untitled carousel',ratio:'4:5',caption:'',signature,pages:[freshSlide()]})
function cardText(g:CanvasRenderingContext2D,copy:string,size:number,y:number,s:Slide,bold:boolean,block:number){
  const base=makeLayer('text',copy).data
  // Bound the block to a portion of the slide. Keep each word visible even
  // when a headline uses Devanagari or contains an unbroken handle.
  const narrow=s.template===4
  const width=narrow?62:s.template===2?74:82
  const x=narrow?Math.max(54,s.x):s.template===2?Math.min(50,s.x):s.x
  const face=bold&&[0,3].includes(s.template)?'Serif':'Sans'
  const buffer=canvas(g.canvas.width,Math.round(g.canvas.height*block/100))
  label(buffer,{...base,ink:s.ink,family:face,bold,align:s.template===5?'center':'left',x,y:50,width,
    size:Math.round(size*1080/buffer.canvas.height),style:'Clean'})
  g.drawImage(buffer.canvas,0,Math.round(y*g.canvas.height/100-buffer.canvas.height/2))
}
async function draw(set:SlideSet,i:number){
  const s=set.pages[i]
  const [w,h]=shapes[set.ratio]
  const g=canvas(w,h)
  const t=templates[s.template]
  g.fillStyle=s.paper;g.fillRect(0,0,w,h)
  const photo=s.photo?await picture(s.photo):null
  const area=(x:number,y:number,width:number,height:number)=>{
    g.fillStyle=t.accent;g.fillRect(x,y,width,height)
    if(photo)crop(g,photo,x,y,width,height,s.px,s.py,s.zoom)
  }
  if(s.template===0){
    area(80,h*.63,w-160,h*.27)
    g.fillStyle=t.accent;g.fillRect(80,h*.142,w-160,7)
  }else if(s.template===1){
    area(0,0,w,h*.535)
    g.fillStyle=t.accent;g.fillRect(80,h*.552,160,14)
  }else if(s.template===2){
    area(0,h*.508,w,h*.492)
    g.fillStyle=t.accent;g.fillRect(w-112,60,32,h*.32)
  }else if(s.template===3){
    g.save();g.translate(w/2,h*.357);g.rotate(-.035)
    g.fillStyle='#fffdf7';g.fillRect(-w*.375,-h*.252,w*.75,h*.524)
    area(-w*.35,-h*.232,w*.7,h*.454)
    g.restore()
  }else if(s.template===4){
    area(0,0,w*.188,h)
    g.save();g.translate(w*.145,h*.87);g.rotate(-Math.PI/2)
    g.fillStyle='#fff';g.font='bold 130px Georgia';g.fillText(String(i+1).padStart(2,'0'),0,0);g.restore()
  }else{
    if(photo){area(0,0,w,h);g.fillStyle='#15132a99';g.fillRect(0,0,w,h)}
    g.strokeStyle=t.accent;g.lineWidth=5;g.strokeRect(54,54,w-108,h-108)
  }
  const left=s.template===4?243:90
  const headerY=s.template===1?h*.594:94
  g.font='700 29px "Segoe UI","Nirmala UI"'
  g.fillStyle=s.ink
  if(s.template===2&&photo){g.fillStyle='#102023cc';g.fillRect(65,h-103,w-130,62);g.fillStyle='#fff'}
  g.fillText(set.signature.slice(0,60),left,s.template===2?h-61:headerY,w-350)
  g.textAlign='right'
  g.fillText((i+1)+' / '+set.pages.length,w-90,s.template===2?h-61:headerY)
  g.textAlign='left'
  // Reserve non-overlapping blocks for the headline and body. Text
  // can be repositioned without drifting through the byline or past the edge.
  const [lo,hi]=[[16,61],[62,96],[6,49],[65,96],[12,94],[13,91]][s.template]
  const limit=hi-lo
  const both=!!s.headline&&!!s.body
  const block=both?Math.min(35,limit*.9):Math.min(26,limit*.75)
  const main=both?block*.59:block
  const offset=Math.max(lo,Math.min(hi-block,s.y-main/2))
  if(s.headline)cardText(g,s.headline,s.size,offset+main/2,s,true,main)
  if(s.body) {
    const sub=both?block*.37:block
    cardText(g,s.body,Math.min(54,s.size*.55),offset+block-sub/2,s,false,sub)
  }
  return g
}

type Props=DeskProps&{deck?:{id:string;load:string};seed?:Seed;task:Task;active:boolean;pending:(v:boolean)=>void}
export function Slides(p:Props){
  const {active,desk,busy,task}=p
  const [book,set]=useState(()=>make(desk.profile.handle||desk.profile.name||''))
  const [index,select]=useState(0)
  const [mode,stage]=useState<'Start'|'Design'|'Export'>('Start')
  const [tool,choose]=useState<'Text'|'Photo'>('Text')
  const [dirty,flag]=useState(false)
  const [report,tell]=useState('')
  const [stills,at]=useState(0)
  const [result,done]=useState('')
  const [queued,queue]=useState<Seed>()
  const [deleting,askDelete]=useState('')
  const copy=book.outline||''
  function draft(text:string){patch({outline:text})}
  const [template,pick]=useState(0)
  const [selected,source]=useState('')
  const surface=useRef<HTMLCanvasElement>(null)
  const dragging=useRef<[number,number]|null>(null)
  const page=book.pages[index]
  const all=desk.library?.decks||[]
  const [w,h]=shapes[book.ratio]
  function changed(v:boolean){p.pending(v);flag(v)}
  function patch(part:Partial<SlideSet>){
    changed(true);set(old=>({...old,...part}));done('');tell('')
  }
  function pagePatch(part:Partial<Slide>){patch({pages:book.pages.map((s,j)=>index===j?{...s,...part}:s)})}
  function changeTemplate(n:number,every=false){
    pick(n)
    const {paper,ink,x,y}=templates[n]
    patch({pages:book.pages.map((s,j)=>every||j===index?{...s,template:n,paper,ink,x,y}:s)})
  }
  function startFrom(seed:Seed) {
    const deck=make(desk.profile.handle||desk.profile.name||'')
    set({...deck,title:seed.topic.split('\n')[0].slice(0,96),outline:seed.topic})
    queue(undefined);source('');pick(0);stage('Start');select(0);changed(true);done('');tell('')
  }
  useEffect(()=>{
    if(!p.seed)return
    if(dirty)queue(p.seed)
    else startFrom(p.seed)
  },[p.seed])
  function load(deck:SlideSet,step:'Start'|'Design'='Design'){
    if(dirty){tell('Save your draft or choose Discard changes first.');return}
    set(deck);select(0);pick(deck.pages[0].template);stage(step);source('');askDelete('');done('');tell('')
  }
  useEffect(()=>{
    const deck=all.find(b=>b.id===p.deck?.id)
    if(deck&&!dirty){queue(undefined);load(deck)}
  },[p.deck])
  function discard(){
    const old=all.find(b=>b.id===book.id)||make(desk.profile.handle||desk.profile.name||'')
    set(old);select(0);source('');pick(old.pages[0].template);changed(false);tell('');done('');askDelete('')
  }
  async function remove(){
    if(!deleting||dirty)return
    if(await updateLibrary(p,{decks:all.filter(b=>b.id!==deleting)}))load(make(desk.profile.handle||desk.profile.name||''),'Start')
  }
  function generate(){
    const lines=copy.split(/\n+/).map(s=>s.trim()).filter(Boolean)
    if(lines.length>20){tell('Use at most 20 nonempty lines.');return}
    if(!lines.length)return
    const pages=lines.map((line,i)=>{
      const [headline,...rest]=line.split('|')
      return {...freshSlide(template,headline.trim(),rest.join('|').trim()),photo:book.pages[i]?.photo}
    })
    if(pages.some(s=>s.headline.length>115||s.body.length>250)){tell('Keep each headline under 116 characters and its supporting line under 251. Use | between the two.');return}
    patch({title:book.title==='Untitled carousel'?pages[0].headline.slice(0,70):book.title,pages});select(0);stage('Design')
  }
  async function save(){
    if(!book.title.trim())return tell('Give your carousel a title first.')
    const value=await updateLibrary(p,{decks:[book,...all.filter(b=>b.id!==book.id)]})
    if(value){changed(false);tell('Saved on this computer.')}
    return value
  }
  async function exportAll(){
    if(book.pages.some(s=>!s.headline.trim()&&!s.body.trim()&&!s.photo)){tell('Fill or remove the empty slides first.');return}
    if(!await save())return
    const path=await task('Making carousel slides',()=>withTemporaryArt(async()=>{
      const slides:string[]=[]
      for(let i=0;i<book.pages.length;i++)slides.push(await savePixels(await draw(book,i),true))
      return invoke<string>('export_slides',{title:book.title,slides,caption:book.caption})
    }))
    if(path)done(path)
  }
  async function photo(multiple=false){
    const ids=await task('Loading local images',()=>takePictures(multiple,multiple?20:1,false,stills))
    if(!ids?.length)return
    if(!multiple){pagePatch({photo:ids[0],px:50,py:50,zoom:100});choose('Photo');return}
    const pages=book.pages.slice()
    ids.forEach((photo,i)=>{pages[i]={...pages[i]||freshSlide(template),photo}})
    patch({pages});select(0);stage('Design')
  }
  function move(e:React.PointerEvent<HTMLCanvasElement>){
    if(!dragging.current)return
    if(Math.hypot(e.clientX-dragging.current[0],e.clientY-dragging.current[1])<3)return
    const [x,y]=point(e)
    pagePatch(tool==='Text'?{x,y}:{px:100-x,py:100-y})
  }
  function switchPage(step:number){
    const pages=book.pages.slice()
    pages.splice(index,1);pages.splice(index+step,0,page)
    patch({pages});select(index+step)
  }
  useEffect(()=>{
    let live=true
    if(active)draw(book,index).then(g=>{if(live)surface.current?.getContext('2d')?.drawImage(g.canvas,0,0)}).catch(e=>{if(live)tell(String(e))})
    return ()=>{live=false}
  },[book,index,active])
  if(!active)return null
  const templatesUI=<div className="template-picker">{templates.map((t,i)=>
    <button key={t.name} aria-pressed={(mode==='Start'?template:page.template)===i} onClick={()=>changeTemplate(i,mode==='Start')}>
      <span style={{background:t.paper,color:t.ink,borderBottomColor:t.accent}}>Aa</span>{t.name}
    </button>)}</div>
  return <div className="sheet slide-room">
    <div className="section-heading wrap"><h2>Carousel builder</h2><small>{dirty?'Unsaved draft':book.title}</small>
      <button className="soft" onClick={()=>load(make(desk.profile.handle||desk.profile.name||''),'Start')}><Plus/>New</button>
      <button disabled={busy} className="primary" onClick={save}><Save/>Save draft</button>{dirty&&<button onClick={discard}>Discard changes</button>}</div>
    {queued&&<div className="inline-message project-search">Save or discard the current draft to start a carousel from “{queued.topic.slice(0,50)}”.
      <button className="soft" disabled={dirty} onClick={()=>startFrom(queued)}>Use idea</button><button onClick={()=>queue(undefined)}>Keep current</button></div>}
    <div className="work-pair">
      <section className="panel picture-desk">
        <div className="line wrap"><Choose values={['3:4','4:5'] as const} label="Slide ratio" value={book.ratio} on={ratio=>patch({ratio})}/><small>{w} × {h}</small></div>
        <canvas className="slide-canvas" width={w} height={h} ref={surface} style={{width:'min(100%, '+(w/h*50)+'vh)'}} onDoubleClick={()=>{if(!busy)void photo()}} title="Double-click to change the picture" onPointerDown={e=>{dragging.current=[e.clientX,e.clientY];e.currentTarget.setPointerCapture(e.pointerId)}} onPointerMove={move} onLostPointerCapture={()=>dragging.current=null}/>
        <div className="line"><button className="soft" disabled={!index} onClick={()=>select(index-1)}><ArrowLeft/></button><strong>Slide {index+1} of {book.pages.length}</strong><button className="soft" disabled={index===book.pages.length-1} onClick={()=>select(index+1)}><ArrowRight/></button></div>
        <div className="pills">{book.pages.map((s,i)=><button key={i} aria-pressed={i===index} title={s.headline} onClick={()=>select(i)}>{i+1}</button>)}</div>
        <div className="line wrap">
          <button className="soft" disabled={book.pages.length>=20} onClick={()=>{patch({pages:[...book.pages,freshSlide(page.template)]});select(book.pages.length);stage('Design')}}><Plus/>Add slide</button>
          <button title="Duplicate slide" disabled={book.pages.length>=20} onClick={()=>{const pages=book.pages.slice();pages.splice(index+1,0,{...page});patch({pages});select(index+1)}}><Copy/></button>
          <button disabled={book.pages.length===1} title="Remove this slide" onClick={()=>{patch({pages:book.pages.filter((_,i)=>i!==index)});select(Math.max(0,index-1))}}><Trash2/></button>
        </div>
        {report&&<p role="status">{report}</p>}
      </section>
      <section className="panel field-guide">
        <Choose label="Carousel step" values={['Start','Design','Export'] as const} value={mode} on={stage}/>
        <label>Project name<input maxLength={96} value={book.title} onChange={e=>patch({title:e.target.value})}/></label>
        {mode==='Start'&&<>
          {!!all.length&&<label>Open a saved carousel<select value="" onChange={e=>{const b=all.find(s=>s.id===e.target.value);if(b)load(b)}}><option value="">Choose a project</option>{all.map(b=><option key={b.id} value={b.id}>{b.title}</option>)}</select></label>}
          {all.some(b=>b.id===book.id)&&<div className="line wrap">
            <button className="soft" disabled={busy} onClick={()=>{set({...book,id:uid(),title:book.title.slice(0,85)+' · copy'});changed(true);askDelete('');done('')}}>Make a copy</button>
            {deleting?<><button onClick={()=>askDelete('')}>Cancel</button><button disabled={busy||dirty} onClick={remove}>Confirm removal</button></>:
              <button disabled={busy||dirty} onClick={()=>askDelete(book.id)}>Remove saved draft</button>}</div>}
          <h2>Choose a layout</h2>{templatesUI}
          <label>Start with an idea<select value={selected} onChange={e=>{
            source(e.target.value)
            const idea=desk.ideas.find(v=>v.id===e.target.value)
            if(idea)draft(idea.script||idea.topic)
          }}><option value="">Write below</option>{desk.ideas.map(i=><option key={i.id} value={i.id}>{i.topic}</option>)}</select></label>
          <label>One slide per line<textarea value={copy} maxLength={7500} rows={5} onChange={e=>draft(e.target.value)} placeholder={'Headline | Supporting detail\nNext headline | Next point'}/></label>
          <button className="primary" disabled={!copy.trim()} onClick={generate}>{book.pages.length===1&&!page.headline?'Create slides':'Replace slide text from lines'}</button>
          <button className="soft" disabled={busy} onClick={()=>void photo(true)}><ImagePlus/>Fill slides with photos or clip stills</button>
        </>}
        {mode==='Design'&&<>
          <Choose values={['Text','Photo'] as const} value={tool} label="Drag on preview" on={choose}/>
          <small>Drag the {tool==='Text'?'headline':'photo'} in the preview. Double-click to replace the picture and keep your writing.</small>
          {tool==='Text'?<>
            <label>Headline<textarea rows={2} maxLength={115} value={page.headline} onChange={e=>pagePatch({headline:e.target.value})}/></label>
            <label>Supporting detail<textarea rows={3} maxLength={250} value={page.body} onChange={e=>pagePatch({body:e.target.value})}/></label>
            <Slider name="Type size" min={42} max={150} value={page.size} set={size=>pagePatch({size})} unit=" px"/>
            <Colours value={page.ink} set={ink=>pagePatch({ink})}/>
            <label className="row-label">Paper colour<input type="color" value={page.paper} onChange={e=>pagePatch({paper:e.target.value})}/></label>
          </>:<>
            <label>Frame from video · seconds<input type="number" min="0" max="3600" value={stills} step=".1" onChange={e=>at(+e.target.value)}/></label>
            <button className="soft" disabled={busy} onClick={()=>void photo()}><ImagePlus/>{page.photo?'Swap picture':'Choose photo or clip'}</button>
            {page.photo&&<>
              <Slider name="Zoom" value={page.zoom} min={100} max={270} set={zoom=>pagePatch({zoom})}/>
              <Slider name="Across" value={page.px} set={px=>pagePatch({px})}/>
              <Slider name="Down" value={page.py} set={py=>pagePatch({py})}/>
              <button onClick={()=>pagePatch({photo:undefined})}>Remove picture</button>
            </>}
          </>}
          {templatesUI}
          <div className="line wrap"><button disabled={!index} onClick={()=>switchPage(-1)}>Move earlier</button><button disabled={index===book.pages.length-1} onClick={()=>switchPage(1)}>Move later</button></div>
        </>}
        {mode==='Export'&&<>
          <label>Byline on every slide<input value={book.signature} maxLength={60} onChange={e=>patch({signature:e.target.value})}/></label>
          <label>Posting caption and hashtags<textarea value={book.caption} maxLength={2200} rows={6} onChange={e=>patch({caption:e.target.value})}/></label>
          <button className="primary" disabled={busy} onClick={exportAll}>Save {book.pages.length} PNG files and caption</button>
          <small>Files stay in your local Carousels folder. You decide when to post.</small>
          {result&&<><p className="selectable">Saved in {result}</p><button className="soft" onClick={()=>invoke('open_location',{location:'carousels'}).catch(e=>tell(String(e)))}>Open Carousels folder</button></>}
          <button className="soft" onClick={()=>p.plan('date','Carousel',book.title,undefined,book.pages.map(i=>[i.headline,i.body].filter(Boolean).join(' | ')).join('\n'))}>Plan a date</button>
        </>}
      </section>
    </div>
  </div>
}
