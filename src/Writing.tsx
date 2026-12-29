import {useEffect,useState} from 'react'
import {invoke} from '@tauri-apps/api/core'
import {ArrowRight,Copy,FileDown,PenLine,Plus,Save,Trash2} from 'lucide-react'
import {Modal} from './Desk'
import {KeyField,type Keys} from './Channel'
import {Page} from './Planning'
import {Choose} from './Finish'
import {copyText,newIdea,updateLibrary,type DeskProps} from './library'
import {drafts,useDraft} from './drafts'

export type Seed={topic:string;hook:string;id:string;idea?:string;facts?:string;source?:string}
export type StartWriting=(topic:string,hook:string)=>void
const modes=['Explainer','Story','Trial','Reply'] as const
type Mode=typeof modes[number]
const words=(text:string)=>text.trim().split(/\s+/).filter(Boolean)
const unique=(items:string[])=>Array.from(new Set(items.map(i=>i.trim()).filter(Boolean)))
function openings(p:DeskProps){
  return unique([...(p.desk.library?.hooks||[]),...p.desk.ideas.flatMap(i=>i.hooks.split('\n')),...(p.desk.library?.results||[]).map(i=>i.hook)])
}
export function Hooks(p:DeskProps&{write:StartWriting}){
  const [search,query]=useState('')
  const [copy,set,discard,dirty]=useDraft(drafts.Hooks,'')
  const pinned=p.desk.library?.hooks||[]
  const list=openings(p).filter(h=>h.toLowerCase().includes(search.trim().toLowerCase()))
  const [amount,more]=useState(18)
  function update(hooks:string[]){return updateLibrary(p,{hooks:unique(hooks)})}
  return <Page title="Hook bank" subtitle="Browse openings from your projects and recorded posts, or save new lines here.">
    <div className="tool-grid">
      <section className="panel field-guide">
        <h2>Collect a line</h2>
        <textarea rows={4} value={copy} onChange={e=>set(e.target.value||undefined)} maxLength={1500} placeholder="One opening per line"/>
        <div className="line wrap">
          <button className="primary" disabled={p.busy||!copy.trim()} onClick={async()=>{if(await update([...copy.split('\n'),...pinned]))discard()}}><Plus/>Save hooks</button>
          {dirty&&<button disabled={p.busy} onClick={discard}>Discard draft</button>}
        </div>
        <small>Project and result hooks stay attached to their source even if you unpin them here.</small>
        <button className="soft" disabled={!copy.trim()} onClick={()=>p.write('',copy.split('\n')[0])}>Open Scriptwriter<ArrowRight/></button>
      </section>
      <section className="panel field-guide">
        <input type="search" aria-label="Search hooks" value={search} onChange={e=>query(e.target.value)} placeholder="Search saved openings"/>
        {!list.length&&<p>{search?'No matching lines.':'Write the opening you want to try, or add one in a project.'}</p>}
        {list.slice(0,amount).map(h=><article className="ranked" key={h}>
          <strong>{h}</strong><small>{words(h).length} words · about {Math.max(1,Math.round(words(h).length/2.5))} seconds at 150 words per minute</small>
          <div className="line wrap"><button className="soft" onClick={()=>p.write('',h)}>Use in script</button>
            <button onClick={()=>copyText(h,p.notify)} title="Copy opening"><Copy/></button>
            <button disabled={p.busy} onClick={()=>void update(pinned.includes(h)?pinned.filter(n=>n!==h):[h,...pinned])}>{pinned.includes(h)?'Unpin':'Pin'}</button></div>
        </article>)}
        {amount<list.length&&<button onClick={()=>more(amount+18)}>More hooks</button>}
      </section>
    </div>
  </Page>
}

function compose(title:string,first:string,notes:string,ending:string,mode:Mode,language:string){
  const bits=notes.split(/\n+/).map(t=>t.trim()).filter(Boolean)
  const point=bits[0]||''
  const detail=bits.slice(1).join('\n')
  const hi=language==='Hindi',mix=language==='Hinglish'
  const lines:Record<Mode,string[]>=hi?{
    Explainer:[title+' कैसे काम करता है?',title+' के पीछे असली वजह क्या है?',title+' को समझने के लिए एक बात पर ध्यान दें।'],
    Story:[title+' की कहानी कहाँ से शुरू हुई?',title+' में एक मोड़ आया।',title+' का ये पल याद रखिए।'],
    Trial:[title+' पर आपका जवाब क्या है?',title+' को ज़रा पास से देखिए।',title+' में आपने क्या देखा?'],
    Reply:[title+' पर एक सवाल।',title+' का छोटा सा जवाब।',title+' की बात एक उदाहरण से समझते हैं।']
  }:mix?{
    Explainer:[title+' kaise kaam karta hai?',title+' ke peeche actual reason kya hai?',title+' samajhna hai? Ek detail dekho.'],
    Story:[title+' ki shuruaat kahan se hui?',title+' ki story mein ek twist hai.',title+' ka ye moment yaad rakhna.'],
    Trial:[title+' pe tumhara guess kya hai?',title+' ko thoda zoom karke dekho.',title+' mein kya notice kiya?'],
    Reply:[title+' pe ek sawaal.',title+' ka short answer.',title+' ko ek example se samjhte hain.']
  }:{
    Explainer:['How does '+title+' work?','What explains '+title+'?',title+'. Here’s the part to watch.'],
    Story:['Where did '+title+' begin?','Start at the turning point in '+title+'.','Remember this detail about '+title+'.'],
    Trial:['What’s your first guess about '+title+'?','Take a closer look at '+title+'.','What did you notice about '+title+'?'],
    Reply:['A question about '+title+'.',title+', in one example.','Here’s the short answer about '+title+'.']
  }
  const hooks=lines[mode].slice()
  if(first.trim())hooks[0]=first.trim()
  const body=bits.join('\n')
  const close=ending.trim()
  return [ [hooks[0],body,close], [hooks[1],detail||point,detail?point:'',close],
    [point||hooks[2],point?hooks[2]:'',detail,close] ].map(parts=>parts.filter(Boolean).join('\n\n'))
}
const providers=['Ollama','Gemini','Antigravity'] as const
export type ScriptSession={title:string;opening:string;facts:string;source:string;end:string;mode:Mode;language:string;scripts:string[]}
const blank:ScriptSession={title:'',opening:'',facts:'',source:'',end:'',mode:'Explainer',language:'',scripts:[]}
export function Scripts(p:DeskProps&{seed?:Seed;keys:Keys;active:boolean;pending:(value:boolean)=>void}){
  const saved=p.desk.library?.writing||blank
  const {profile}=p.desk
  const [title,rename]=useState(saved.title)
  const [opening,lead]=useState(saved.opening)
  const [facts,notes]=useState(saved.facts)
  const [source,cite]=useState(saved.source)
  const [end,close]=useState(saved.end)
  const [mode,choose]=useState<Mode>(saved.mode)
  const [language,lang]=useState(saved.language)
  const [scripts,update]=useState<string[]>(saved.scripts)
  const [provider,service]=useState<typeof providers[number]>('Ollama')
  const [models,model]=useState({Ollama:'',Gemini:'gemini-3.5-flash-lite',Antigravity:''})
  const [sending,wait]=useState(false)
  const [include,includeProfile]=useState(false)
  const [prompt,confirm]=useState<string>()
  const [failure,fail]=useState('')
  const [name,pick]=useState('')
  const [pending,replace]=useState<Seed>()
  const work:ScriptSession={title,opening,facts,source,end,mode,language,scripts}
  const modified=(Object.keys(work) as (keyof ScriptSession)[]).some(k=>JSON.stringify(work[k])!==JSON.stringify(saved[k]))
  const [overwrite,ask]=useState(false)
  useEffect(()=>{p.pending(modified)},[modified,p.pending])
  function load(value:ScriptSession){
    rename(value.title);lead(value.opening);notes(value.facts);cite(value.source);close(value.end);pick('')
    choose(value.mode);lang(value.language);update(value.scripts);replace(undefined);fail('');ask(false)
  }
  const selectedLanguage=language||(/hinglish/i.test(profile.language)?'Hinglish':/hindi|हिन्दी|हिंदी/i.test(profile.language)?'Hindi':'English')
  const items=p.active?openings(p):[]
  function useSeed(seed:Seed){
    load({...blank,mode,language,title:seed.topic,opening:seed.hook,facts:seed.facts||'',source:seed.source||''})
    pick(seed.idea||'')
  }
  useEffect(()=>{if(p.seed){if(modified||facts.trim()||scripts.length||opening||title)replace(p.seed);else useSeed(p.seed)}},[p.seed])
  if(!p.active)return null
  const brief=[
    'Write three distinct original Instagram Reel scripts in '+selectedLanguage+' for a '+mode.toLowerCase()+'. Aim for 30 to 45 seconds each.',
    'Use only the supplied facts. Mark unsupported claims [check] and preserve links beside the relevant facts. Start with a spoken hook and finish with a specific payoff. Avoid copied wording.',
    'Return the three scripts separated by a line containing only ---. Use plain text. Do not access files or use tools.',
    'Topic: '+title,opening?'Opening direction: '+opening:'',facts?'Notes: '+facts:'',source?'Sources: '+source:'',end?'Ending: '+end:'',
    include&&profile.audience?'Audience: '+profile.audience.slice(0,600):'',include&&profile.voice?'Voice: '+profile.voice.slice(0,800):'',
    include&&profile.proof?'Examples and evidence: '+profile.proof.slice(0,800):''
  ].filter(Boolean).join('\n')
  function create(){
    if(!title.trim())return
    if(scripts.length&&!overwrite){ask(true);return}
    update(compose(title.trim(),opening,facts,end,mode,selectedLanguage));ask(false);fail('')
  }
  async function generate(){
    if(!prompt||sending)return
    wait(true);fail('')
    try{
      const reply=await invoke<string>('ask_provider',{request:{provider:provider.toLowerCase(),model:models[provider].trim(),prompt,confirmed:true,effort:'medium',key:provider==='Gemini'?p.keys.key.trim():'',frames:[]}})
      const drafts=reply.split(/\n\s*---+\s*\n/).filter(s=>s.trim())
      if(!drafts.length)throw Error('The assistant returned an empty reply.')
      update(drafts);ask(false);confirm(undefined)
    }catch(e){fail(String(e))}finally{wait(false)}
  }
  async function save(list:string[]){
    const ideas=list.filter(s=>s.trim()).map((script,i)=>({...newIdea(title.trim()+' · '+mode+(list.length>1?' '+(i+1):'')),script,angle:opening.slice(0,500),sources:source,hooks:script.split('\n')[0].slice(0,650),status:'Draft'}))
    if(ideas.length)await p.save({...p.desk,library:{...p.desk.library,writing:work},ideas:[...ideas,...p.desk.ideas]})
  }
  return <Page title="Scriptwriter" subtitle="Shape one set of notes into three spoken drafts. Keep the evidence beside the writing.">
    <div className="line wrap project-search">
      <button className="soft" onClick={()=>load(blank)} disabled={p.busy||modified}>New brief</button>
      <small>{modified?'Unsaved changes':saved.title||saved.opening||saved.facts?'Working draft saved on this computer':'Start from notes or a project.'}</small>
      {modified&&<button disabled={p.busy} onClick={()=>load(saved)}>Discard changes</button>}
      <button className="primary" disabled={p.busy||!modified} onClick={()=>updateLibrary(p,{writing:work})}><Save/>Save working draft</button>
    </div>
    <div className="tool-grid writing">
      <section className="panel field-guide">
        {pending&&<div className="inline-message"><strong>Use the new brief?</strong><p>This replaces the draft on this page.</p><button className="soft" onClick={()=>useSeed(pending)}>Use brief</button><button onClick={()=>replace(undefined)}>Keep draft</button></div>}
        <div className="line wrap"><h2>Story brief</h2><select aria-label="Script language" value={selectedLanguage} onChange={e=>lang(e.target.value)}>{['English','Hindi','Hinglish'].map(v=><option key={v}>{v}</option>)}</select></div>
        <Choose values={modes} value={mode} on={choose} label="Type of script"/>
        {p.desk.ideas.length>0&&<label>Start with a saved project<select value={name} onChange={e=>{
          const idea=p.desk.ideas.find(i=>i.id===e.target.value)
          if(idea){
            const seed={topic:idea.topic,hook:idea.hooks.split('\n')[0]||idea.angle,idea:idea.id,id:idea.id,facts:idea.script,source:idea.sources}
            if(modified||scripts.length)replace(seed);else useSeed(seed)
          }else pick('')
        }}><option value="">Select an idea</option>{p.desk.ideas.map(i=><option key={i.id} value={i.id}>{i.topic}</option>)}</select></label>}
        <label>Topic<input value={title} maxLength={500} onChange={e=>rename(e.target.value)} placeholder="The story you want to explain"/></label>
        <label>Opening line<input list="openings" value={opening} maxLength={450} onChange={e=>lead(e.target.value)} placeholder="Write one or choose a saved hook"/></label>
        <datalist id="openings">{items.slice(0,150).map(s=><option value={s} key={s}/>)}</datalist>
        <label>Story beats, one per line<textarea value={facts} rows={6} maxLength={9500} onChange={e=>notes(e.target.value)} placeholder="Lead fact, evidence, a detail worth showing…"/></label>
        {profile.proof&&<details><summary>Examples from Brain</summary><p className="selectable">{profile.proof}</p><button onClick={()=>notes((facts+'\n'+profile.proof).trim().slice(0,9500))}><Plus/>Add to notes</button></details>}
        <label>Sources and questions<textarea value={source} maxLength={3000} rows={2} onChange={e=>cite(e.target.value)}/></label>
        <label>Payoff or invitation<input value={end} maxLength={400} onChange={e=>close(e.target.value)}/></label>
        <button className="primary" disabled={!title.trim()||!facts.trim()||sending} onClick={create}><PenLine/>{scripts.length?'Rebuild drafts from notes':'Make three local drafts'}</button>
        {overwrite&&<div className="inline-message">Replace all drafts with new ones?
          <button className="soft" onClick={create}>Replace drafts</button><button onClick={()=>ask(false)}>Keep current</button></div>}
        <small>The offline option rearranges your own lines into three editable openings. It adds no research or unverified facts.</small>
        <details><summary>Optional writing assistant</summary><div className="field-guide">
          <Choose values={providers} value={provider} on={service} label="Provider"/>
          <label>Model {provider==='Antigravity'?'(optional)':''}<input maxLength={100} value={models[provider]} onChange={e=>model({...models,[provider]:e.target.value})}/></label>
          {provider==='Gemini'&&<KeyField keys={p.keys}/>}
          <label className="row-label"><input type="checkbox" checked={include} onChange={e=>includeProfile(e.target.checked)}/>Include Brain voice, audience and proof</label>
          <button className="soft" onClick={()=>confirm(brief)} disabled={!title.trim()||sending||provider!=='Antigravity'&&!models[provider].trim()||provider==='Gemini'&&!p.keys.key.trim()}>Review text for {provider}</button>
        </div></details>
        <button onClick={()=>copyText(brief,p.notify)}><Copy/>Copy prompt</button>
      </section>
      <section className="panel field-guide">
        <div className="line wrap"><h2>Script drafts</h2>{scripts.length>0&&<button className="soft" disabled={p.busy||!title.trim()} onClick={()=>save(scripts)}><Save/>Save all</button>}</div>
        {!scripts.length&&<><p>Add a topic and your own story beats. The first draft leads with your hook, the second changes the order, and the third opens with a fact.</p>
          <button className="soft" onClick={()=>p.go('Hooks')}>Find a hook<ArrowRight/></button></>}
        {scripts.map((text,i)=><article key={i} className="ranked">
          <strong>Draft {i+1}</strong><small>{words(text).length} words · about {Math.round(words(text).length/2.5)} seconds at 150 words per minute</small>
          <textarea maxLength={11000} aria-label={'Script '+(i+1)} rows={9} value={text} onChange={e=>{update(scripts.map((s,j)=>i===j?e.target.value:s))}}/>
          <div className="line wrap">
            <button className="soft" disabled={p.busy||!text.trim()||!title.trim()} onClick={()=>save([text])}>Save draft</button>
            <button onClick={()=>copyText(text,p.notify)} title="Copy script"><Copy/></button>
            <button title="Save a text file" onClick={()=>invoke<string|null>('save_text_file',{kind:'script',body:[title,text,source].join('\n\n')}).then(v=>{if(v)p.notify('Saved '+v)}).catch(e=>p.notify(String(e)))}><FileDown/></button>
          </div>
        </article>)}
        <small>Save working draft keeps your notes and versions together. Save draft adds a script to My projects.</small>
      </section>
    </div>
    {prompt!==undefined&&<Modal title={'Send to '+provider+'?'} close={()=>{if(!sending)confirm(undefined)}}><div className="field-guide">
      {scripts.length>0&&<p>The reply will replace your current script drafts.</p>}
      <textarea rows={11} value={prompt} disabled={sending} maxLength={21000} onChange={e=>confirm(e.target.value)}/>
      <small>{provider==='Ollama'?'Text goes to Ollama on this PC.':'This sends the displayed text to your selected provider and may cost money.'} The reply replaces the drafts on this screen.</small>
      {failure&&<p role="alert">{failure}</p>}
      <button className="primary" disabled={!prompt.trim()||sending} onClick={generate}>{sending?'Waiting for drafts…':'Send reviewed text'}</button>
    </div></Modal>}
  </Page>
}
