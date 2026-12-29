import { useState } from 'react'
import { invoke } from '@tauri-apps/api/core'
import { ArrowUp, Bot, Box, Check, ChevronDown, Clipboard, Clapperboard, FilePenLine, Layers, Plus, Smile, UserRound, X } from 'lucide-react'
import { Modal, type Plan, type Room } from './Desk'

export const types=[
  {title:'Talking head',Icon:UserRound,desc:'News, opinion and explainers',hint:'What’s the story? Add your claim, source or opening line.',action:'Add footage'},
  {title:'Faceless 3D',Icon:Box,desc:'Narration and Blender scenes',hint:'What should we see in 3D? Describe the mechanism and what changes.',action:'Plan scenes'},
  {title:'Host + 3D',Icon:Layers,desc:'On camera with 3D cutaways',hint:'Which part needs a 3D cutaway, and when should we come back to you?',action:'Plan cutaways'},
] as const
export type Format=typeof types[number]['title']
export type Keys={key:string;setKey:(v:string)=>void}
const providers={notes:'My notes',antigravity:'Antigravity',gemini:'Gemini API',ollama:'Ollama'}
type Provider=keyof typeof providers
const initialModels={notes:'',gemini:'gemini-3.5-flash-lite',antigravity:'',ollama:''}
const hints={notes:'',antigravity:'Optional CLI model ID',gemini:'Gemini model ID',ollama:'Installed model name'}
export function KeyField({keys}:{keys:Keys}){
  return <label>Gemini API key · this session only
    <input type="password" autoComplete="off" spellCheck={false} value={keys.key} onChange={e=>keys.setKey(e.target.value)} placeholder="Paste your own key"/>
  </label>
}
export function Composer({format,setFormat,plan,go,keys,openTray,write,slides}:{
  write:(topic:string,hook:string)=>void;slides:(topic:string)=>void
  format:Format;setFormat:(t:Format)=>void;plan:Plan;go:(r:Room)=>void;keys:Keys;openTray:()=>void
}){
  const [topic,setTopic]=useState('')
  const [destination,route]=useState<'Reel'|'Slides'|'Not sure'>('Reel')
  const [provider,choose]=useState<Provider>('notes')
  const [models,setModels]=useState(initialModels)
  const [effort,setEffort]=useState('medium')
  const [settings,show]=useState(false)
  const [confirm,preview]=useState('')
  const [loading,wait]=useState(false)
  const [error,fail]=useState('')
  const [messages,setMessages]=useState<{user:string;reply:string;by:string}[]>([])
  const selected=types.find(t=>t.title===format)??types[0]
  const model=models[provider].trim()
  const chat=provider!=='notes'
  function submit(){
    if(loading)return
    if(!chat){if(destination==='Slides'){slides(topic);return}plan('topic',destination==='Reel'?format:destination,topic);return}
    if(!topic.trim()){fail('Write a message first.');return}
    if((!model&&provider!=='antigravity')||(provider==='gemini'&&!keys.key.trim())){show(true);return}
    const history=messages.slice(-3).map(m=>'Creator: '+m.user+'\nAssistant: '+m.reply.slice(0,1500)).join('\n')
    preview(['Help plan a Hey Nerd '+(destination==='Slides'?'carousel':destination==='Not sure'?'story':format+' reel')+'. Reply in text only. Do not read files, run tools, change anything or publish.',history,'Creator: '+topic].filter(Boolean).join('\n'))
  }
  async function send(){
    const prompt=confirm
    preview('');wait(true);fail('')
    try{
      const reply=await invoke<string>('ask_provider',{request:{provider,model,effort,prompt,confirmed:true,key:provider==='gemini'?keys.key.trim():'',frames:[]}})
      setMessages([...messages,{user:topic,reply,by:providers[provider]}]);setTopic('')
    }catch(e){fail(String(e))}finally{wait(false)}
  }
  const last=messages.at(-1)
  return <>
    <div className="pills format-choice">{(['Reel','Slides','Not sure'] as const).map(k=><button aria-pressed={k===destination} onClick={()=>route(k)} key={k}>{k}</button>)}</div>
    {destination==='Reel'&&<div className="channel-modes" role="group" aria-label="Project type">
      {types.map(({title,desc,Icon},idx)=><button key={title} className={'paper-card tint-'+[2,1,4][idx]} aria-pressed={format===title}
        onClick={()=>setFormat(title)}><Icon/><span><strong>{title}</strong><small>{desc}</small></span>{format===title&&<Check/>}</button>)}
    </div>}
    <section className="composer channel-composer" aria-label="New idea">
      {last&&chat&&<article className="chat-reply">
        <div className="line"><strong>{last.by}</strong><small>Last reply · {messages.length} turns</small>
          <button onClick={()=>setMessages([])} title="Clear conversation" aria-label="Clear conversation" disabled={loading}><X/></button></div>
        <p>{last.reply}</p><button onClick={()=>plan('script',format,last.user.slice(0,500),undefined,last.reply.slice(0,10000))}><FilePenLine/>Save as draft</button>
      </article>}
      <textarea rows={2} value={topic} maxLength={chat?2500:500} disabled={loading}
        onChange={e=>{setTopic(e.target.value);fail('')}} placeholder={chat?'Ask for a hook, a tighter script or a shot list…':destination==='Reel'?selected.hint:destination==='Slides'?'What connects your slides?':'What caught your attention?'}
        aria-label="Your idea" onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing){e.preventDefault();submit()}}}/>
      {error&&<small role="alert">{error}</small>}
      <div className="line">
        <button onClick={()=>destination==='Slides'?slides(topic):destination==='Not sure'?go('Strategy'):format==='Talking head'?openTray():plan('scenes',format,topic)}><Clapperboard/>{destination==='Slides'?'Build slides':destination==='Not sure'?'Strategist':selected.action}</button>
        <button className="model-button" disabled={loading} onClick={()=>show(true)} title="Choose agent, model and effort">
          {chat?<Bot/>:<FilePenLine/>}<span>{loading?'Waiting…':providers[provider]}{chat&&model?' · '+model:''}{provider==='antigravity'?' · '+effort:''}</span><ChevronDown/>
        </button>
        <button disabled={loading} className="primary" title={chat?'Review message':'Develop this idea'} aria-label={chat?'Review message':'Develop this idea'} onClick={submit}>{chat?<ArrowUp/>:<Plus/>}</button>
      </div>
    </section>
    <div className="channel-actions">
      <button onClick={()=>plan('angle',destination==='Reel'?format:destination,topic)}><FilePenLine/>Find an angle</button>
      <button onClick={()=>topic.trim()?write(topic.trim(),''):go('Scripts')}>Write script</button>
      <button onClick={()=>go('Reverse')}>Reverse Engineer</button>
      <button className="meme-button" onClick={()=>go('Meme')}><Smile/>Add meme</button>
    </div>
    {settings&&<Modal title="Choose your assistant" close={()=>show(false)}>
      <div className="note-form">
        <div className="providers">{(Object.keys(providers) as Provider[]).map(p=><button key={p} aria-pressed={provider===p} onClick={()=>{choose(p);fail('')}}>{providers[p]}{provider===p&&<Check/>}</button>)}</div>
        {chat?<><label>Model<input value={models[provider]} placeholder={hints[provider]} maxLength={100}
          onChange={e=>setModels({...models,[provider]:e.target.value})}/></label>
          {provider==='gemini'&&<KeyField keys={keys}/>}
          {provider==='antigravity'&&<label>Effort<select value={effort} onChange={e=>setEffort(e.target.value)}>
            {['low','medium','high','xhigh','max'].map(e=><option key={e}>{e}</option>)}</select></label>}
          <small>{provider==='ollama'?'Uses the running Ollama service on this PC. Choose an installed local model.':
            provider==='antigravity'?'Uses your signed-in Antigravity CLI in plan mode. Leave model blank for the CLI default. Your provider’s usage limits apply.':
              'Uses your Gemini API account. Each request may incur a charge.'} You’ll review the text before sending. Clips and files stay out of chat.</small>
          <small>Changing provider keeps the last three turns in the next message preview. Clear the conversation to start fresh.</small>
        </>:<p>Keep the idea on your computer. The plus button opens your planning notes.</p>}
        <div className="line"><button onClick={()=>navigator.clipboard.writeText([format,topic].join('\n')).then(()=>show(false)).catch(()=>fail('Clipboard unavailable.'))}><Clipboard/>Copy for Codex</button>
          <button className="primary" onClick={()=>show(false)}>Done</button></div>
      </div></Modal>}
    {confirm&&<Modal title={'Send to '+providers[provider]+'?'} close={()=>preview('')}>
      <div className="note-form"><textarea rows={8} aria-label="Review outgoing text" value={confirm} onChange={e=>preview(e.target.value)}/>
      <small>{provider==='ollama'?'Send this text to Ollama on this computer.':'Only the displayed prompt is passed to this provider. Usage may be billed. '+(provider==='antigravity'?'Your CLI settings and connected tools still apply.':'')}</small>
      <div className="line"><button onClick={()=>preview('')}>Cancel</button><button className="primary" onClick={()=>void send()}>Send message</button></div></div>
    </Modal>}
  </>
}
