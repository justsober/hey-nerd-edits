import {useEffect,useMemo,useState} from 'react'
import {invoke} from '@tauri-apps/api/core'
import {Check,FileDown,Plus,Trash2} from 'lucide-react'
import {type CaptionStyle,type Transcript,type Word,type Span,type Clip,type Edit,clock} from './edit'
import type {ToolProps} from './CutTools'

const initial:CaptionStyle={samples:1,center_x:500,center_y:730,height:45,color:'#FFFFFF',outline:'#101512',background:null,highlight:'#FDD36C',bold:true,uppercase:false,words_per_caption:4}
type Props=ToolProps&{clip:Clip;edit:Edit;range:Span;choose:(s:Span)=>void;valid:boolean}
export function CaptionControls({clip,edit,room,range,choose,change,task,speechReady,busy,go,valid}:Props){
  const track=edit.transcript
  const words=track?.words||[]
  const [language,locale]=useState(track?.language||'Auto')
  const [anchor,select]=useState<number>()
  const [value,write]=useState('')
  const [query,search]=useState('')
  const [result,status]=useState('')
  const [offset,page]=useState(0)
  const [review,confirm]=useState<'replace'|'clear'>()
  const [newWord,add]=useState('')
  const style=track?.style||initial
  const pageSize=120
  const word=anchor!==undefined?words[anchor]:undefined
  useEffect(()=>{select(undefined);page(0);status('');confirm(undefined)},[track?.words])
  const matches=useMemo(()=>{
    const needle=query.trim().toLocaleLowerCase()
    return words.flatMap((word,i)=>!needle||word.text.toLocaleLowerCase().includes(needle)?[i]:[])
  },[track?.words,query])
  const fill=(v:Partial<Transcript>)=>{
    const transcript:Transcript={language,words,burn:room==='Captions',style,...track,...v}
    change({...edit,transcript})
    status('')
  }
  const patch=(v:Partial<CaptionStyle>)=>fill({style:{...style,...v}})
  async function listen(){
    confirm(undefined)
    const data=await task('Transcribing locally',()=>invoke<Word[]>('speech_ranges',{id:clip.id,language}))
    if(!data)return
    if(!data.length){status('No speech detected. You can still type a caption for a selected range.');return}
    fill({language,words:data.slice().sort((a,b)=>a.frame-b.frame)})
    search('')
  }
  async function captions(){
    const path=await task('Saving caption file',()=>invoke<string|null>('export_subtitles',{id:clip.id,edit}))
    if(path)status('Saved '+path)
  }
  function replace(all=false,erase=false){
    if(!word||anchor==null||busy)return
    if(erase){fill({words:words.filter((_,i)=>i!==anchor)});return}
    const replacement=value.trim()
    if(!replacement)return
    fill({words:words.map((w,i)=>i===anchor||all&&w.text.toLowerCase()===word.text.toLowerCase()?{...w,text:replacement}:w)})
  }
  function insert(){
    const items=newWord.trim().split(/\s+/).filter(Boolean)
    const length=range.end-range.start
    if(!valid||!items.length||busy)return
    if(items.length>length){status('Extend the range. Each word needs at least one frame.');return}
    if(words.some(w=>w.end>range.start&&w.frame<range.end)){
      status('Choose an empty time range or edit the existing words there.');return
    }
    const additions=items.map((text,i)=>({text,frame:range.start+Math.floor(i*length/items.length),end:range.start+Math.floor((i+1)*length/items.length)}))
    fill({words:[...words,...additions].sort((a,b)=>a.frame-b.frame)});add('');search('')
  }
  return <>
    <div className="line wrap">
      <select aria-label="Language" value={language} onChange={e=>locale(e.target.value)}>
        {['Auto','English','Hindi','Hinglish'].map(l=><option key={l}>{l}</option>)}
      </select>
      {speechReady===false?<button className="soft" onClick={()=>go('Settings')}>Set up transcription</button>:
       <button className="soft" disabled={busy||!clip.audio} onClick={()=>words.length?confirm('replace'):void listen()}>Transcribe locally</button>}
    </div>
    {review&&<div className="inline-message">
      <small>{review==='replace'?'Replace the current transcript and its corrections?':'Remove this transcript from the edit?'}</small>
      <button disabled={busy} onClick={()=>confirm(undefined)}>Cancel</button>
      <button disabled={busy} className="soft" onClick={()=>review==='replace'?void listen():change({...edit,transcript:undefined})}>Continue</button>
    </div>}
    {words.length>0?<><small>{words.length} words · Choose a word, then Shift-click another to select a phrase. Suggested fillers and repeated words are highlighted.</small>
      <input type="search" aria-label="Search transcript" placeholder="Find a word" value={query} onChange={e=>{search(e.target.value);page(0)}}/>
      {!matches.length?<small>No matching words.</small>:<div className="words">
        {matches.slice(offset,offset+pageSize).map(i=>{
          const w=words[i]
          const t=w.text.toLowerCase().replace(/[^\p{L}\p{M}]/gu,'')
          const filler=['um','uh','umm','erm','hmm','अ','मतलब'].includes(t)||i>0&&words[i-1].text.toLowerCase()===w.text.toLowerCase()
          return <button key={i} aria-pressed={range.start<=w.frame&&range.end>=w.end&&(range.end-range.start<clip.frames||i===anchor)}
            title={clock(w.frame)} className={filler?'suggestion':''} onClick={e=>{
              const first=e.shiftKey&&anchor!==undefined&&words[anchor]?anchor:i
              select(first);write(words[first].text)
              choose({start:words[Math.min(first,i)].frame,end:words[Math.max(first,i)].end})
            }}>{w.text}</button>
        })}
      </div>}
      {matches.length>pageSize&&<div className="line wrap">
        <button disabled={!offset} onClick={()=>page(offset-pageSize)}>Previous</button>
        <small>{offset+1}–{Math.min(offset+pageSize,matches.length)} of {matches.length}</small>
        <button disabled={offset+pageSize>=matches.length} onClick={()=>page(offset+pageSize)}>Next</button></div>}
      {word&&<div className="field-guide correction">
        <label>Correct “{word.text}” at {clock(word.frame)}<input value={value} maxLength={90} onChange={e=>write(e.target.value)} onKeyDown={e=>{if(e.key==='Enter')replace()}}/></label>
        <div className="line wrap">
          <button className="soft" disabled={!value.trim()||busy} onClick={()=>replace()}><Check/>Change</button>
          <button disabled={!value.trim()||busy} onClick={()=>replace(true)}>Change all matches</button>
          <button disabled={busy} onClick={()=>replace(false,true)}>Remove word</button>
        </div><small>Word changes affect captions only. Use Cut selected speech to remove picture and sound.</small>
      </div>}
      <label className="row-label"><input type="checkbox" checked={!!track?.burn} disabled={busy} onChange={e=>fill({burn:e.target.checked})}/>Show these captions in the MP4</label>
      {track?.burn&&<details><summary>Style &amp; position</summary><div className="field-guide">
        <div className="caption-sample" style={{color:style.color,fontWeight:style.bold?700:400,textTransform:style.uppercase?'uppercase':'none'}}>
          <span style={{backgroundColor:style.background||'transparent'}}><b style={{color:style.highlight||style.color}}>{word?.text||words[0].text}</b> {words[1]?.text||'…'}</span>
        </div>
        <div className="duo">
          <label>Words per line<select disabled={busy} value={style.words_per_caption??4} onChange={e=>patch({words_per_caption:+e.target.value})}>{[1,2,3,4,5,6,7,8].map(n=><option key={n}>{n}</option>)}</select></label>
          <label>Position<select disabled={busy} value={style.center_y} onChange={e=>patch({center_y:+e.target.value})}><option value="190">Top</option><option value="500">Centre</option><option value="730">Lower</option><option value="850">Bottom</option></select></label>
        </div>
        <label>Text size <output>{(style.height/10).toFixed(1)}%</output><input type="range" disabled={busy} min="32" max="88" value={style.height} onChange={e=>patch({height:+e.target.value})}/></label>
        <label className="row-label">Text colour<input disabled={busy} type="color" value={style.color} onChange={e=>patch({color:e.target.value})}/></label>
        <label className="row-label"><input disabled={busy} type="checkbox" checked={!!style.highlight} onChange={e=>patch({highlight:e.target.checked?'#FDD36C':null})}/>Highlight spoken word
          {style.highlight&&<input disabled={busy} type="color" aria-label="Highlight colour" value={style.highlight} onChange={e=>patch({highlight:e.target.value})}/>}</label>
        <label className="row-label"><input disabled={busy} type="checkbox" checked={!!style.background} onChange={e=>patch({background:e.target.checked?'#151F1A':null})}/>Solid backing
          {style.background&&<input disabled={busy} type="color" aria-label="Backing colour" value={style.background} onChange={e=>patch({background:e.target.value})}/>}</label>
        <div className="line wrap">
          <label className="row-label"><input disabled={busy} type="checkbox" checked={style.uppercase} onChange={e=>patch({uppercase:e.target.checked})}/>Capitals</label>
          <label className="row-label"><input disabled={busy} type="checkbox" checked={style.bold} onChange={e=>patch({bold:e.target.checked})}/>Bold</label>
        </div>
        <small>Use Preview edit for actual timing and placement. This track takes priority over captions from a reference.</small>
      </div></details>}
      <div className="line wrap"><button className="soft" disabled={busy} onClick={captions}><FileDown/>Export edited SRT</button>
        <button disabled={busy} onClick={()=>confirm('clear')}><Trash2/>Clear transcript</button></div>
      <small>Saving a project keeps the words and corrections. Words touched by cuts are left out of the caption export.</small>
    </>:<small>Use local transcription or type a caption below. A manual caption needs no speech model.</small>}
    <details open={room==='Captions'&&!words.length||undefined}><summary>Add text for the selected range</summary>
      <div className="field-guide"><small>Set start and end below, then enter a short line. Words are spaced evenly across this range.</small>
        <input maxLength={120} placeholder="Type a caption" value={newWord} onChange={e=>add(e.target.value)}/>
        <button className="soft" disabled={busy||!newWord.trim()||!valid} onClick={insert}><Plus/>Add at {clock(range.start)} – {clock(range.end)}</button>
      </div>
    </details>
    {result&&<small className="selectable" role="status">{result}</small>}
  </>
}

