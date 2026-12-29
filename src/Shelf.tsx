import { useEffect, useState } from 'react'
import { convertFileSrc, invoke, isTauri } from '@tauri-apps/api/core'
import { ArrowUpRight, CirclePlay, FileVideo, FolderOpen, Plus, RefreshCw, ScanLine, Smile } from 'lucide-react'
import { Modal, type Room } from './Desk'
import { fileName, isVideo } from './tray'

export type Entry={path:string;name:string;kind:'project'|'edit'|'draft'|'reference'|'meme';changed:number}
export const frameAt=(path:string,at=0,small=false)=>invoke<string>('read_frame',{path,at,small})
const thumbs=new Map<string,string>()
export function Thumb({item}:{item:Entry}){
  const id=item.path+'_'+item.changed
  const [src,set]=useState(thumbs.get(id))
  useEffect(()=>{
    if(thumbs.has(id)||item.kind==='project')return
    let active=true
    const thumbnail=item.kind==='edit'?frameAt(item.path,8,true).catch(()=>frameAt(item.path,0,true)):frameAt(item.path,0,true)
    thumbnail.then(v=>{
      if(thumbs.size>36)thumbs.clear()
      thumbs.set(id,v)
      if(active)set(v)
    }).catch(()=>{})
    return ()=>{active=false}
  },[id])
  return <span className="poster" style={src?{backgroundImage:"url("+src+")"}:undefined}>{src?<img src={src} alt=""/>:<FileVideo/>}</span>
}
export type ShelfActions={
  visible:boolean;stage:(paths:string[],role?:'media'|'visuals')=>void; reference:(p:string)=>void
  reuse:(p:string)=>void; go:(r:Room)=>void; busy:boolean
}
const categories=['Recent edits','References','Memes'] as const
const captions={edit:'Export',draft:'Working cut',project:'Project',reference:'Style reference',meme:'Reaction'}
export function Shelf({visible,stage,reference,reuse,go,busy}:ShelfActions){
  const [list,setList]=useState<Entry[]>([])
  const [added,add]=useState<Entry[]>([])
  const [tab,setTab]=useState<number>(0)
  const [more,show]=useState(3)
  const [error,fail]=useState('')
  const [selected,select]=useState<Entry>()
  const [preview,setPreview]=useState('')
  async function refresh(){
    if(!isTauri())return
    try{setList(await invoke<Entry[]>('list_media'));fail('')}catch(e){fail(String(e))}
  }
  useEffect(()=>{if(visible)void refresh()},[visible])
  const items=[...added,...list].filter(i=>tab===0?['edit','project','draft'].includes(i.kind):i.kind===(tab===1?'reference':'meme'))
    .filter((i,j,arr)=>arr.findIndex(v=>v.path===i.path)===j)
  async function pick(){
    try{
      const [path]=await invoke<string[]>('pick_files',{kind:'video',multiple:false})
      if(path)add(a=>[{name:fileName(path),path,kind:'reference',changed:Date.now()},...a])
    }catch(e){fail(String(e))}
  }
  async function view(item:Entry){
    if(item.kind==='project'){stage([item.path]);return}
    setPreview('')
    try{
      if(isVideo(item.path)){
        await invoke('play_file',{path:item.path});setPreview(convertFileSrc(item.path))
      }else setPreview(await frameAt(item.path))
      select(item)
    }catch(e){fail(String(e))}
  }
  return <section className="shelf">
    <div className="shelf-head">
      {categories.map((n,i)=><button key={n} aria-pressed={tab===i} onClick={()=>{setTab(i);show(3);fail('')}}>{n}</button>)}
      <span/>
      {tab===1&&<button onClick={()=>void pick()}><Plus/>Add reference</button>}
      {tab===2&&<button onClick={()=>go('Meme')}><Smile/>Make a meme</button>}
      {items.length>3&&<button onClick={()=>show(more>=items.length?3:more+3)}>{more>=items.length?'Show less':'More'}</button>}
      <button aria-label="Refresh media" title="Refresh media" onClick={()=>void refresh()}><RefreshCw/></button>
    </div>
    {error&&<p role="alert">{error}</p>}
    {items.length?<div className="shelf-grid">{items.slice(0,more).map(i=><article key={i.path+i.changed}>
      <button className="preview-item" title={i.name} onClick={()=>void view(i)}>
        <Thumb item={i}/><span className="badge">{captions[i.kind]}</span>
        <span className="play-item">{isVideo(i.path)?<CirclePlay/>:<ArrowUpRight/>}</span>
      </button>
      <div className="line"><button className="title-link" onClick={()=>void view(i)} title={i.name}>{i.name}</button>
        {i.kind==='project'?<button onClick={()=>stage([i.path])}><FolderOpen/>Open</button>:
          i.kind==='meme'?<button onClick={()=>reuse(i.path)}>Remix</button>:
          <button disabled={busy} onClick={()=>reference(i.path)}><ScanLine/>Use style</button>}</div>
    </article>)}</div>:<p className="shelf-empty">{tab===2?'Your saved memes appear here. Start with a photo or a short clip.':tab===1?'Choose a local reference video to preview it or use its look.':'Saved projects and exports in your editing folders will appear here.'}</p>}
    {selected&&<Modal title={selected.name} close={()=>select(undefined)}>
      <div className="media-modal">
        {isVideo(selected.path)?<video controls preload="metadata" src={preview} onError={()=>fail('This file may need conversion to play in the preview.')}/>:<img src={preview} alt="Meme preview"/>}
        <div className="line wrap">
          <button onClick={()=>{select(undefined);reuse(selected.path)}}><Smile/>Remix</button>
          {isVideo(selected.path)&&<button disabled={busy} onClick={()=>{select(undefined);reference(selected.path)}}><ScanLine/>Use style</button>}
          <button className="primary" onClick={()=>{select(undefined);stage([selected.path],selected.kind==='meme'?'visuals':'media')}}><Plus/>Add to tray</button>
        </div>
        <small>{selected.kind==='edit'?'This is a finished export. Adding it starts from its rendered video.':'Original files stay unchanged.'}</small>
      </div>
    </Modal>}
  </section>
}
