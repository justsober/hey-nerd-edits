import { useEffect, useState } from 'react'
import { invoke } from '@tauri-apps/api/core'
import { ArrowRight, Check, CirclePlay, Copy, FileImage, FileText, FileVideo2, FolderOpen, Palette as Paint, Plus, Save, ScanLine, Upload, X } from 'lucide-react'
import { clock, presets, seconds, shotBoundaries, type AutoOptions, type Recipe, type ScanMode, type ScanReport } from './edit'
import { type Mode, type Room } from './Desk'
import { isVideo, fileName, isProject, type Tray } from './tray'

const allFeatures = { pacing: true, color: true, framing: true, transitions: true, captions: true }
const scanTime = (ms:number) => ms < 1000 ? (ms || '<1')+' ms' : (ms/1000).toFixed(2)+' s'
type Feature = keyof typeof allFeatures

function aspect(w: number, h: number) {
  let a = w, b = h
  while (b) [a, b] = [b, a % b]
  return `${w / a}:${h / a}`
}

function ShotList({recipe,notify}:{recipe:Recipe;notify:(text:string)=>void}){
  const boundaries=[0,...shotBoundaries(recipe).filter(t=>t>0&&t<recipe.frames),recipe.frames]
  const shots=boundaries.slice(0,-1).map((start,i)=>({start,end:boundaries[i+1]}))
  const [page,show]=useState(0)
  const pages=Math.ceil(shots.length/8)
  const visible=shots.slice(page*8,page*8+8)
  async function copy(file=false){
    const lines=shots.map(({start,end},i)=>[i+1,clock(start),clock(end),end-start].join('\t'))
    if(file){
      try{
        const path=await invoke<string|null>('save_text_file',{kind:'shots',body:['Shot\tIn\tOut\tFrames',...lines].join('\r\n')})
        if(path)notify('Shot list saved in '+path)
      }catch(e){notify(String(e))}
      return
    }
    try{
      await navigator.clipboard.writeText(['Shot\tIn\tOut\tFrames',...lines].join('\n'))
      notify('Shot list copied. Paste it into your notes or a spreadsheet.')
    }catch{notify('Clipboard unavailable. Select the timecodes to copy them manually.')}
  }
  return <section className="panel field-guide shot-list">
    <div className="line wrap"><h2>Shot list</h2><button className="soft" onClick={()=>void copy()}><Copy/>Copy all</button><button onClick={()=>void copy(true)}>Save TSV</button></div>
    <p>{shots.length} estimated {shots.length===1?'shot':'shots'} · {seconds(recipe.frames/shots.length)} average</p>
    <table><thead><tr><th>Shot</th><th>In</th><th>Out</th><th>Length</th></tr></thead>
      <tbody>{visible.map(({start,end},i)=><tr key={start}>
        <td>{page*8+i+1}</td><td>{clock(start)}</td><td>{clock(end)}</td><td>{seconds(end-start)}</td>
      </tr>)}</tbody></table>
    {pages>1&&<div className="line"><button disabled={!page} onClick={()=>show(page-1)}>Previous</button>
      <small>{page+1} / {pages}</small><button disabled={page===pages-1} onClick={()=>show(page+1)}>Next</button></div>}
    <div className="sampled-colours">{recipe.palette.map(c=><span key={c}><i style={{background:c}}/>{c}</span>)}</div>
    <small>Timecodes use a 30 fps clock. {recipe.version===4?'Quick scan checks every fifth frame and can miss short shots.':'A fast camera move can look like a cut.'}</small>
  </section>
}

function transitionStats(transitions: NonNullable<Recipe['look']>['transitions']) {
  const dissolves = transitions.filter(t => t.kind === 'dissolve').length
  const wipes = transitions.filter(t => t.kind.startsWith('wipe_')).length
  const dips = transitions.length - dissolves - wipes
  const kinds = [
    dissolves && `${dissolves} dissolve${dissolves === 1 ? '' : 's'}`,
    dips && `${dips} dip${dips === 1 ? '' : 's'}`,
    wipes && `${wipes} wipe${wipes === 1 ? '' : 's'}`,
  ].filter(Boolean)
  return kinds.length ? `Likely · ${kinds.join(' · ')}` : 'No fades, dissolves or wipes detected'
}

function ReferenceStats({ recipe, available, options, toggle }: {
  recipe: Recipe
  available: Record<Feature, boolean>
  options: AutoOptions
  toggle: (key: Feature) => void
}) {
  const { width, height, frames, cuts, palette, look } = recipe
  const boundaries = shotBoundaries(recipe)
  const captions = look?.captions
  const ranges = ['shadows', 'midtones', 'highlights'].filter((_,i) => look?.color.tones?.[i])
  const row = (key: Feature, label: string, detail: string, hint?: string) =>
    <label className="feature-option" title={hint}>
      <input type="checkbox" checked={options[key]} disabled={!available[key]}
        aria-label={label} aria-describedby={`detail-${key}`} onChange={() => toggle(key)} />
      <span>{label}</span>
      <small id={`detail-${key}`}>
        {key === 'captions' && captions && <i title={captions.color} style={{ backgroundColor: captions.color }} />}
        {key === 'captions' && captions?.highlight && <i title="Spoken word" style={{backgroundColor: captions.highlight}} />}
        {detail}
      </small>
    </label>

  return <div className="reference-stats">
    <div className="reference-line">
      <span>{width} × {height} · {clock(frames)}</span>
      {palette.length > 0 && <span className="reference-palette">
        Sampled colors
        {palette.map((color, i) => <span key={i} role="img" aria-label={color} title={color}
          style={{ backgroundColor: color }} />)}
      </span>}
    </div>
    {!!boundaries.length && <svg className="reference-ticks" viewBox={`0 0 ${frames} 20`} preserveAspectRatio="none"
      role="img" aria-label="Estimated cuts and transitions across the reference">
      <path d={cuts.map(frame => `M${frame} 0v20`).join(' ')} vectorEffect="non-scaling-stroke" />
      {look?.transitions.map(t => <rect key={t.start} x={t.start} y={2} height={16}
        width={t.end - t.start} fill="var(--color-accent)" stroke="none" />)}
    </svg>}
    <fieldset className="style-features">
      <legend>Use in Auto Edit</legend>
      {row('pacing', 'Pacing', boundaries.length
        ? `${boundaries.length + 1} estimated shots · ${seconds(frames / (boundaries.length + 1))} average`
        : 'No scene changes detected')}
      {look ? <>
        {row('color', 'Color',
          `Brightness ${look.color.brightness}/255 · saturation ${look.color.saturation}/255`,
          `Contrast ${look.color.contrast} · warmth ${look.color.warmth}` +
            (ranges.length ? ` · Tint measured in ${ranges.join(', ')}` : ''))}
        {row('framing', 'Framing', `${aspect(width, height)} · ${look.framing.face_samples
          ? `face in ${look.framing.face_samples}/${look.samples} samples` : 'aspect ratio only'}`)}
        {row('transitions', 'Transitions', recipe.version!==2?'Available after detailed scan':transitionStats(look.transitions))}
        {row('captions', 'Caption style', recipe.version!==2?'Available after detailed scan':!captions ? 'No consistent captions detected'
          : !options.speech ? 'Requires Match speech'
          : `Est. ${captions.bold ? 'bold' : 'regular'}${captions.uppercase ? ' caps' : ''} · ${(captions.height / 10).toFixed(1)}% high` +
            (captions.words_per_caption ? ` · ${captions.words_per_caption} word${captions.words_per_caption === 1 ? '' : 's'}` : '') +
            (captions.highlight ? ' · Word highlight' : ''))}
      </> : <small>This style has pacing only. Analyze the original video again to measure other features.</small>}
    </fieldset>
  </div>
}


type Props = {
  scanMode:ScanMode; setScanMode:(mode:ScanMode)=>void
  visualReady?:boolean; speechReady?:boolean; reference?:ScanReport; room: Room; mode: Mode; go:(r:Room)=>void
  tray:Tray; stage:(f:string[],role?:'video'|'visuals'|'media')=>void; setTray:(t:Tray)=>void
  preset:keyof typeof presets; setPreset:(p:keyof typeof presets)=>void
  desktop:boolean; busy:boolean
  open:(input:'auto'|'project'|'example',recipe?:Recipe,options?:AutoOptions,files?:string[])=>void
  task:<T>(label:string,action:()=>Promise<T>)=>Promise<T|undefined>
  notify:(msg:string)=>void
}

const looks = [
  ['Comeback story','Build up to the turning point. Leave space for the setback.','Gentle','The return.'],
  ['Numbers & evidence','Hold a document in frame long enough to read the source.','Balanced','42%'],
  ['Game walkthrough','Show each change in sequence, then reveal the result.','Tight','Level 03'],
  ['Culture scrapbook','Pair archive images with a personal observation.','Balanced','From the archive'],
  ['Product & mechanism','Cut between a close detail and the product in use.','Tight','Inside out'],
  ['Direct Q&A','Leave the natural breaths and pauses in the answer.','Gentle','You asked…'],
] as const

export function Setup({scanMode,setScanMode,visualReady,speechReady,reference:incoming,room,mode,go,tray,stage,setTray,preset,setPreset,desktop,busy,open,task,notify}:Props) {
  const [recipe,setRecipe] = useState<Recipe>()
  const [stages,setStages]=useState<ScanReport['stages']>()
  const [speech,setSpeech] = useState(true)
  const [language,setLanguage]=useState<AutoOptions['language']>('auto')
  const [vision,setVision]=useState(true)
  useEffect(()=>{if(visualReady!==undefined)setVision(visualReady)},[visualReady])
  useEffect(()=>{if(speechReady!==undefined)setSpeech(speechReady)},[speechReady])
  const [matchesOnly,setMatchesOnly]=useState(false)
  const [features,setFeatures]=useState(allFeatures)
  const [styleName,setStyleName]=useState('')
  const [gallery,setGallery]=useState<[string,Recipe][]>([])
  const [mood,setMood]=useState('')
  const [fit,setFit]=useState<AutoOptions['fit_mode']>('auto')
  const reverse=room==='Reverse'
  const palette=room==='Palette'||reverse
  useEffect(()=>{
    if(!desktop||!palette)return
    let current=true
    invoke<[string,Recipe][]>('list_styles').then(v=>{if(current)setGallery(v)}).catch(e=>notify(String(e)))
    return ()=>{current=false}
  },[desktop,palette,recipe,notify])
  const name = styleName.trim()
  const valid = /^[\p{L}\p{N}\p{M} _-]{1,64}$/u.test(name)
  const available={
    pacing:!!(recipe?.cuts.length||recipe?.look?.transitions.length),color:!!recipe?.look,
    framing:!!recipe?.look,transitions:!!recipe?.look?.transitions.length,captions:speech&&!!recipe?.look?.captions,
  }
  const options:AutoOptions={
    speech,language,vision:speech&&vision,matchesOnly:speech&&matchesOnly,fit_mode:fit,
    pacing:available.pacing&&features.pacing,color:available.color&&features.color,
    framing:available.framing&&features.framing,transitions:available.transitions&&features.transitions,
    captions:available.captions&&features.captions,
  }
  const useStyle=options.pacing||options.color||options.framing||options.transitions||options.captions
  const apply=(r?:Recipe,times?:ScanReport['stages'])=>{
    setStages(times)
    setRecipe(r);setFeatures(allFeatures);setStyleName(times?'':r?.name||'')
  }
  useEffect(()=>{if(incoming)apply(incoming.recipe,incoming.stages)},[incoming])
  async function reference(cmd:'analyze_reference'|'open_style',sample=false){
    if(cmd==='open_style'){
      const style=await task('Opening style',()=>invoke<Recipe|null>(cmd))
      if(style)apply(style)
      return
    }
    const result=await task(sample?'Reading reference':'Choose a reference',()=>invoke<ScanReport|null>(cmd,{sample,mode:reverse?scanMode:'quick'}))
    if(result)apply(result.recipe,result.stages)
  }
  async function saveStyle(){
    if(!recipe||!valid)return
    const path=await task('Saving style',()=>invoke<string>('save_style',{name,recipe}))
    if(path){setRecipe({...recipe,name});notify('Saved style to '+path)}
  }
  async function refine(precisionOnly:boolean){
    const result=await task('Inspecting the reference',()=>invoke<ScanReport>('refine_reference',{expected:recipe,precisionOnly}))
    if(result){
      setRecipe(result.recipe);setStages(result.stages)
      notify('Scan complete. Save the style to keep these measurements.')
    }
  }
  async function pick(kind:'video'|'visuals'|'media'){
    const files=await task('Choosing footage',()=>invoke<string[]>('pick_files',{kind,multiple:kind!=='video'}))
    if(files?.length)stage(files,kind)
  }
  const {main,visuals}=tray
  const project=isProject(main)
  const disabled=busy||!desktop
  const hasVisuals=visuals.length>0
  const referencePanel=<div className="reference-panel panel">
    <div className="line"><h2>Reference style</h2>
      {recipe && <button disabled={busy} aria-label="Clear reference" onClick={()=>apply()}><X/></button>}</div>
    {recipe?<><strong className="reference-name">{recipe.name}</strong>
      {recipe.version>=3&&<div className="scan-choice">
        <small>{recipe.version===4?'Quick scan · 6 fps estimates. Use 30 fps for finer cut timing.':'Full timing · 30 fps.'} {stages?'Detailed scan also checks faces, captions and transitions.':'Reopen the original video to scan further.'}</small>
        {stages&&<div className="line wrap">
          {recipe.version===4&&<button className="soft" disabled={disabled} onClick={()=>void refine(true)}>Refine cuts at 30 fps</button>}
          {visualReady?<button className="soft" disabled={disabled} onClick={()=>void refine(false)}>Run detailed scan</button>:<button className="soft" onClick={()=>go('Settings')}>Set up local vision</button>}
        </div>}
      </div>}
      {recipe.version===2&&<small>Detailed scan · {recipe.look?.samples} frames inspected</small>}
      {stages?.length?<small className="scan-times" role="status">
        {stages.length>1&&<strong>{scanTime(stages.reduce((total,[,ms])=>total+ms,0))} total · </strong>}
        {stages.map(([stage,ms])=>stage+' '+scanTime(ms)).join(' · ')}
      </small>:null}
      <ReferenceStats recipe={recipe} available={available} options={options}
        toggle={k=>setFeatures(p=>({...p,[k]:!p[k]}))}/>
      <form className="save-style line" onSubmit={e=>{e.preventDefault();void saveStyle()}}>
        <input aria-label="Style name" placeholder="Name this look" value={styleName} maxLength={64} onChange={e=>setStyleName(e.target.value)}/>
        <button className="soft" disabled={disabled||!valid}><Save/>Save style</button>
      </form>
      {!!name&&!valid&&<small>Use letters, numbers, spaces, hyphens or underscores.</small>}
      {options.captions&&<small>Captioned projects store the words and their timing.</small>}
    </>:<>
      {!reverse&&<p>Start with a 6 fps estimate of cuts, colours and frame shape. Refine timing or inspect faces, captions and transitions afterwards.</p>}
      {visualReady===false&&<small>For face framing, transitions and caption detection, set up local vision in Settings.</small>}
      <div className="line wrap">
        <button className="soft" disabled={disabled} onClick={()=>void reference('analyze_reference')}><ScanLine/>Analyse a video</button>
        <button disabled={disabled} onClick={()=>void reference('open_style')}><FolderOpen/>Open style</button>
      </div>
      {reverse&&<button className="tool-example" disabled={disabled} onClick={()=>void reference('analyze_reference',true)}><CirclePlay/>Analyse the sample</button>}
    </>}
    {palette && recipe && <button className="primary" onClick={()=>go('Footage')}>Use with footage<ArrowRight/></button>}
  </div>
  if(reverse)return <div className="sheet reverse-room">
    <header className="page-title"><h1>Reverse Engineer</h1><p>Study a finished video and save its editing style for your footage.</p></header>
    <div className="tool-grid"><div>
      <div className="panel scan-mode">
        <label>Scan mode<select aria-label="Scan mode" disabled={disabled} value={scanMode} onChange={e=>setScanMode(e.target.value as ScanMode)}>
          <option value="quick">Quick · 6 fps</option>
          <option value="timing">Precise cuts · 30 fps</option>
          <option value="detailed" disabled={!visualReady}>Detailed · 30 fps + vision</option>
        </select></label>
        <small>{scanMode==='quick'?'Estimate cuts and colours first. You can refine short shots afterwards.':scanMode==='timing'?'Read all 30 fps cut positions and colours in one pass.':'Check cuts, colours, framing, captions and transitions together.'} Applies to the next video you choose or drop.</small>
      </div>
      {referencePanel}
      {recipe&&<div className="line wrap"><button className="soft" disabled={disabled} onClick={()=>void reference('analyze_reference')}>Analyse another video</button></div>}
    </div><div className="tray-side">
    {recipe?<ShotList recipe={recipe} notify={notify} key={JSON.stringify([recipe.name,recipe.frames,recipe.cuts])}/>:<aside className="panel field-guide"><h2>What gets measured</h2>
      <p><strong>Rhythm</strong>Shot lengths, cut points and estimated transitions.</p>
      <p><strong>Picture</strong>Colour palette, aspect ratio and framing.</p>
      <p><strong>Text</strong>Caption placement and styling when detected.</p>
      <small>Drop a video here. Apply its colours and frame shape to your recording, or add cutaways to match the rhythm.</small>
    </aside>}
    <button className="soft" onClick={()=>go('Palette')}><Paint/>Saved looks · {gallery.length}</button></div></div>
  </div>
  if(palette)return <div className="sheet palette-page">
    <header className="page-title"><h1>Palette</h1><p>Use a reference from your computer or start with an editing mood.</p></header>
    <div className="palette-tools">{referencePanel}
      <div className="panel saved-looks">
        <h2>Saved looks</h2>
        {gallery.length?gallery.map(([title,r])=>
          <button key={title} disabled={busy} onClick={()=>apply(r)}><span>{title}</span>
            <span className="swatches">{r.palette.map((c,i)=><i key={i} style={{background:c}}/>)}</span><ArrowRight/></button>
        ):<><p>Save a reference style to see its colour swatches and versions here.</p>
          <div className="swatches demo">{['#143933','#2F685F','#F6F3E9','#A63E20','#ECB077','#CBD9B5'].map(c=><i key={c} title={c} style={{background:c}}/>)}</div>
          <small>Hey Nerd Edits · desk colours</small></>}
      </div>
    </div>
    <div className="section-heading"><h2>Editing moods</h2><small>Choose a starting pace and a framing preference.</small></div>
    <div className="looks">{looks.map(([title,desc,pace,example],i)=>
      <button className={'paper-card tint-'+i} key={title} aria-pressed={mood===title} onClick={()=>{
        setMood(title);setPreset(pace);setFit(i===1||i===2?'paper_frame':'auto')
        notify(title+' selected. '+pace+' trim with '+(i===1||i===2?'paper margins.':'automatic framing.'))
      }}><span className="specimen">{example}</span><strong>{title}{mood===title&&<Check/>}</strong>
        <small>{desc}</small><span className="kicker">{pace} trim</span></button>)}</div>
  </div>

  const fileRow=(path:string,idx:number)=>{
    const Icon=isVideo(path)?FileVideo2:/\.(pdf|hncut)$/i.test(path)?FileText:FileImage
    return <div key={path} className="file-row"><Icon/><span title={path}>{fileName(path)}</span>
      {idx>=0&&isVideo(path)&&<button title="Make this the main recording" onClick={()=>{
        setTray({main:path,visuals:visuals.map(p=>p===path?main:p).filter(Boolean)})
      }}>Make main</button>}
      <button aria-label={'Remove '+fileName(path)} onClick={()=>setTray(idx<0?{main:'',visuals}:{main,visuals:visuals.filter(p=>p!==path)})}><X/></button>
    </div>
  }
  return <div className="sheet tray-page">
    <header className="page-title"><h1>{project?'Open your project':mode}</h1>
      <p>{project?'Review the saved edit and its original footage.':mode==='B-roll + voice-over'?'Choose a video with your narration, then add your other shots.':'Start with a main video. Add the shots you want to show over it.'}</p></header>
    <div className="stage-layout">
      <section className="panel tray-panel">
        <div className="line"><h2>{project?'Project':'Your footage'}</h2>
          {(main||hasVisuals)&&<button disabled={busy} onClick={()=>setTray({main:'',visuals:[]})}>Clear tray</button>}</div>
        {main?<><span className="kicker">{project?'Saved edit':'Main video · supplies the audio'}</span>{fileRow(main,-1)}</>:
          <button className="drop-zone" disabled={disabled} onClick={()=>void pick(hasVisuals?'video':'media')}>
            <Upload/><strong>{hasVisuals?'Choose main video':'Choose files or drop them here'}</strong>
            <small>{hasVisuals?'MP4, MOV, MKV, WebM, AVI or M4V':'Videos, photos and PDFs · first video is your main clip'}</small>
          </button>}
        {!project&&<>
          <div className="line"><strong>Supporting visuals</strong><small>{visuals.length} / 12</small>
            <button className="soft" disabled={disabled||visuals.length>=12} onClick={()=>void pick('visuals')}><Plus/>Add visuals</button></div>
          {visuals.map(fileRow)}
          {!hasVisuals&&<small>Optional. Add photos, muted clips or the first page of a PDF.</small>}
          <hr/><div className="line wrap"><strong>Pause trim</strong>
            <div className="preset-group">{(Object.keys(presets) as (keyof typeof presets)[]).map(p=>
              <button key={p} aria-pressed={p===preset} onClick={()=>{setPreset(p);setMood('')}}>{p}</button>)}</div></div>
          <small>Trim pauses of {seconds(presets[preset].gap)} or longer.{mood?' · '+mood:''}</small>
          {hasVisuals&&<><label className="line">Visual fit
            <select value={fit} onChange={e=>{setFit(e.target.value as AutoOptions['fit_mode']);setMood('')}}>
              <option value="auto">Auto · blur or paper</option><option value="blur_fill">Blur fill</option>
              <option value="cover_crop">Fill and crop</option><option value="paper_frame">Paper frame</option>
              <option value="dark_pad">Dark margins</option></select></label>
          </>}
          {(hasVisuals||recipe?.look?.captions)&&<details className="matching"><summary>Speech and visual matching</summary>
              {(visualReady===false||speechReady===false)&&<small>Get the optional speech and vision tools in Settings. Basic editing works without them.</small>}
              <label><input type="checkbox" checked={speech} disabled={speechReady===false} onChange={e=>setSpeech(e.target.checked)}/>Match speech</label>
              <label>Language<select aria-label="Speech language" value={language} disabled={!speech} onChange={e=>setLanguage(e.target.value as AutoOptions['language'])}>
                <option value="auto">Auto-detect</option><option value="english">English</option>
                <option value="hindi">Hindi</option><option value="hinglish">Hinglish</option></select></label>
              <label><input type="checkbox" checked={options.vision} disabled={!speech||visualReady===false} onChange={e=>setVision(e.target.checked)}/>Analyse images and videos</label>
              <label><input type="checkbox" checked={options.matchesOnly} disabled={!speech} onChange={e=>setMatchesOnly(e.target.checked)}/>Only use visuals that match speech</label>
            </details>}
          {recipe&&!hasVisuals&&<small>{options.color||options.framing||options.captions?'Selected picture or caption settings will apply to the main clip. Add cutaways to match the shot rhythm.':'Add supporting visuals to match the shot rhythm. A clip alone will only trim pauses.'}</small>}
        </>}
        <button className="primary make" disabled={disabled||!main}
          onClick={()=>open('auto',!project&&useStyle&&(hasVisuals||options.color||options.framing||options.captions)?recipe:undefined,
            hasVisuals?options:{...options,vision:false,speech:options.captions},[main,...visuals])}>
          {project?'Open project':'Make my edit'}<ArrowRight/></button>
      </section>
      <div className="tray-side">{!project&&referencePanel}
        <div className="panel shortcuts">
          <button onClick={()=>go('Palette')}><Paint/>Browse Palette<ArrowRight/></button>
          <button disabled={disabled} onClick={()=>open('project')}><FolderOpen/>Open saved project<ArrowRight/></button>
          <button disabled={disabled} onClick={()=>open('example')}><CirclePlay/>Try the sample<ArrowRight/></button>
        </div>
      </div>
    </div>
  </div>
}
