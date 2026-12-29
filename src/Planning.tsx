import { useEffect, useState, type ReactNode } from 'react'
import {ArrowLeft, ArrowRight, CalendarPlus, Check, Copy, PenLine, Plus, Save, Trash2} from 'lucide-react'
import { Modal, type Idea } from './Desk'
import { Choose } from './Finish'
import {changeDate,copyText,localDay,measure,newIdea,reviewRows,status,uid,updateLibrary,type DeskProps,type RecordItem} from './library'
import {drafts,useDraft} from './drafts'
import {invoke} from '@tauri-apps/api/core'

export function Page({title,subtitle,children}:{title:string;subtitle:string;children:ReactNode}){
  return <div className="sheet planning-page"><header className="page-title"><h1>{title}</h1><p>{subtitle}</p></header>{children}</div>
}
function summary(d:Date){
  return d.toLocaleDateString(undefined,{month:'long',year:'numeric'})
}
function encodeIcs(s:string){return s.replace(/\\/g,'\\\\').replace(/\r?\n/g,'\\n').replace(/([,;])/g,'\\$1')}
function scheduleFile(ideas:Idea[]){
  const events=ideas.filter(i=>i.date&&status(i)!=='Posted').map(i=>{
    const date=i.date.replaceAll('-','')
    const start=i.time?'DTSTART:'+date+'T'+i.time.replace(':','')+'00':'DTSTART;VALUE=DATE:'+date
    return ['BEGIN:VEVENT','UID:'+encodeIcs(i.id)+'@heynerdedits','DTSTAMP:'+new Date().toISOString().replace(/[-:]/g,'').slice(0,15)+'Z',start,
    'SUMMARY:'+encodeIcs(i.topic),'DESCRIPTION:'+encodeIcs([i.format,i.angle,i.account].filter(Boolean).join(' · ')),'END:VEVENT'].join('\r\n')
  })
  return ['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Hey Nerd//Edits//EN',...events,'END:VCALENDAR',''].join('\r\n')
}
export function Calendar(p:DeskProps){
  const [day,set]=useState(localDay())
  const now=new Date(day+'T12:00:00')
  const start=changeDate(day,1-now.getDate())
  const offset=(new Date(start+'T12:00:00').getDay()+6)%7
  const items=p.desk.ideas.filter(i=>i.date).sort((a,b)=>(a.date+(a.time||'')).localeCompare(b.date+(b.time||'')))
  const [moving,move]=useState('')
  const [time,when]=useState('10:00')
  function month(step:number){set(localDay(new Date(now.getFullYear(),now.getMonth()+step,1)))}
  async function reschedule(){
    const ideas=p.desk.ideas.map(i=>i.id===moving?{...i,date:day,time,status:'Planned'}:i)
    if(await p.save({...p.desk,ideas}))move('')
  }
  async function saveFile(){
    try{
      const out=await invoke<string|null>('save_text_file',{kind:'calendar',body:scheduleFile(items)})
      if(out)p.notify('Local calendar saved in '+out)
    }catch(e){p.notify(String(e))}
  }
  return <Page title="Calendar" subtitle="Dates are local reminders for you. Nothing is uploaded or posted.">
    <div className="work-pair calendar-pair">
      <section className="panel field-guide">
        <div className="line wrap"><h2>{summary(now)}</h2><button className="soft" aria-label="Previous month" onClick={()=>month(-1)}><ArrowLeft/></button><button onClick={()=>set(localDay())}>Today</button><button className="soft" aria-label="Next month" onClick={()=>month(1)}><ArrowRight/></button></div>
        <div className="calendar-grid">
          {['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(s=><small key={s}>{s}</small>)}
          {Array.from({length:42},(_,i)=>{
            const date=changeDate(start,i-offset)
            const events=items.filter(a=>a.date===date)
            return <button key={date} aria-label={date+' · '+events.length+' projects'} title={events.map(a=>a.topic).join('\n')} aria-pressed={day===date} className={date.slice(0,7)===day.slice(0,7)?'':'dim'} onClick={()=>set(date)}>
              {Number(date.slice(-2))}{events.length>0&&<strong>{events.length}</strong>}
            </button>
          })}
        </div>
        <div className="line wrap"><button className="soft" disabled={!items.some(i=>status(i)!=='Posted')} onClick={saveFile}>Export .ics calendar</button><button onClick={()=>p.go('Review')}>Weekly review<ArrowRight/></button></div>
      </section>
      <section className="panel field-guide">
        <h2>{now.toLocaleDateString(undefined,{weekday:'short',day:'numeric',month:'long'})}</h2>
        {!items.some(i=>i.date===day)&&<p>Nothing planned for this day.</p>}
        {items.filter(i=>i.date===day).map(item=><button key={item.id} className="list-row" onClick={()=>p.plan('date',item.format,item.topic,item)}><span><small>{item.time||'Any time'} · {status(item)}</small><strong>{item.topic}</strong></span><PenLine/></button>)}
        <button className="primary" onClick={()=>p.plan('topic','Reel','',{...newIdea(''),date:day,status:'Planned'})}><Plus/>New project for this date</button>
        <hr/>
        <label>Move a project here<select value={moving} onChange={e=>move(e.target.value)}><option value="">Choose project</option>{p.desk.ideas.filter(i=>status(i)!=='Posted').map(i=><option value={i.id} key={i.id}>{i.topic}</option>)}</select></label>
        <div className="line wrap"><input aria-label="Local time" type="time" value={time} onChange={e=>when(e.target.value)}/><button className="soft" disabled={p.busy||!moving} onClick={reschedule}><CalendarPlus/>Set date</button></div>
      </section>
    </div>
    <section className="panel field-guide below"><h2>Upcoming</h2>
      {items.filter(i=>i.date>=localDay()&&status(i)!=='Posted').slice(0,16).map(i=><button key={i.id} className="list-row" onClick={()=>set(i.date)}><span><small>{i.date} · {i.time||'Any time'} {i.account}</small><strong>{i.topic}</strong></span><ArrowRight/></button>)}
      {!items.some(i=>i.date>=localDay()&&status(i)!=='Posted')&&<p>Give a project a date to start your schedule.</p>}
    </section>
  </Page>
}

export function Weekly(p:DeskProps){
  const [end,set]=useState(localDay())
  const start=changeDate(end,-6)
  const records=p.desk.library?.results||[]
  const mine=records.filter(r=>r.group==='Mine')
  const recent=measure(mine).filter(r=>r.date>=start&&r.date<=end)
  const top=recent[0]
  const next=p.desk.ideas.filter(i=>status(i)!=='Posted'&&i.date>end&&i.date<=changeDate(end,7))
  const overdue=p.desk.ideas.filter(i=>i.date&&i.date<end&&status(i)!=='Posted')
  const jobs=p.desk.library?.deals?.filter(d=>d.stage!=='Closed'&&d.due&&d.due<=changeDate(end,7))||[]
  const views=recent.reduce((n,i)=>n+i.views,0)
  const saved=recent.reduce((n,i)=>n+i.saves,0)
  const review=['Hey Nerd · '+start+' – '+end,recent.length+' recorded posts, '+views.toLocaleString()+' views and '+saved.toLocaleString()+' saves.',
    top?'Best relative result · '+top.name+(top.ratio!==null?' ('+top.ratio.toFixed(2)+'× baseline)':''):'Add your own post metrics in Results to compare them.',
    'Next seven days · '+next.length+' projects',...next.map(i=>i.date+' · '+i.topic),overdue.length+' dates to revisit. '+jobs.length+' brand deadlines coming up or overdue.'].join('\n')
  return <Page title="Weekly review" subtitle="A local summary of the seven days up to the date you select.">
    <div className="line wrap project-search"><button onClick={()=>set(changeDate(end,-7))}><ArrowLeft/>Previous</button><input aria-label="Review through" type="date" value={end} onChange={e=>{if(e.target.value)set(e.target.value)}}/><button onClick={()=>set(changeDate(end,7))}>Next<ArrowRight/></button><button className="soft" onClick={()=>set(localDay())}>This week</button></div>
    <div className="metric-strip">{[[recent.length,'Recorded posts'],[views.toLocaleString(),'Views'],[saved.toLocaleString(),'Saves'],[next.length,'Upcoming']].map(([value,name])=><div className="panel" key={name}><strong>{value}</strong><small>{name}</small></div>)}</div>
    <div className="tool-grid"><section className="panel field-guide">
      <h2>What stood out</h2>
      {top?<><strong>{top.name}</strong><p>{top.hook||'No opening recorded.'}</p><p>{top.ratio!==null?top.ratio.toFixed(2)+'× its comparison average.':'Add a baseline or another post for a comparison.'}</p>
        <button className="soft" onClick={()=>p.go('Strategy')}>Explore the outliers</button></>:<p>No results for this week. Add post dates and metrics manually or import a CSV.</p>}
      <button className="primary" onClick={()=>p.go('Results')}>Open results</button>
      <button onClick={()=>void copyText(review,p.notify)}><Copy/>Copy this review</button>
    </section><section className="panel field-guide"><h2>Next steps</h2>
      {overdue.map(i=><button key={i.id} className="list-row" onClick={()=>p.plan('date',i.format,i.topic,i)}><span><small>Check status · {i.date}</small><strong>{i.topic}</strong></span><ArrowRight/></button>)}
      {jobs.map(d=><button key={d.id} className="list-row" onClick={()=>p.go('Partners')}><span><small>{d.due} · {d.stage}</small><strong>{d.name}</strong></span></button>)}
      {!jobs.length&&!overdue.length&&<p>No dates need attention. {next.length?'Check the order of the next few posts.':'Choose a date for your next draft.'}</p>}
      <button className="soft" onClick={()=>p.go('Calendar')}>Plan the next week</button>
    </section></div>
  </Page>
}

const emptyRecord=():RecordItem=>({id:'',name:'',date:localDay(),views:0,baseline:0,link:'',hook:'',saves:0,shares:0,likes:0,group:'Mine'})
function csv(text:string){
  const rows:string[][]=[]
  let quoted=false,cell='',row:string[]=[]
  for(let i=0;i<text.length;i++){
    const c=text[i]
    if(c==='"'){
      if(quoted&&text[i+1]==='"'){cell+=c;i++}else quoted=!quoted
    }else if(!quoted&&c===','){row.push(cell.trim());cell=''}
    else if(!quoted&&c==='\n'){row.push(cell.trim());if(row.some(Boolean))rows.push(row);row=[];cell=''}
    else if(c!=='\r')cell+=c
  }
  if(quoted)throw Error('Check quotes in the CSV.')
  row.push(cell.trim());if(row.some(Boolean))rows.push(row)
  if(rows.length<2||rows.length>501)throw Error('Choose a header and 1–500 result rows.')
  const keys=rows.shift()!.map(k=>k.toLowerCase().replace(/^\uFEFF/,'').trim())
  const find=(...names:string[])=>keys.findIndex(k=>names.includes(k))
  const title=find('title','name','caption','description'),views=find('views','plays','video views')
  if(title<0||views<0)throw Error('The CSV needs title and views columns.')
  return rows.map((r,i)=>{
    const get=(...names:string[])=>r[find(...names)]||''
    const n=(s:string)=>{
      const num=Number(s.replaceAll(',',''))
      if(!Number.isSafeInteger(num)||num<0)throw Error('Check numbers on row '+(i+2))
      return num
    }
    const date=get('date','published','publish time').slice(0,10)
    if(!r[title]||!r[views]||date&&(!/^\d{4}-\d\d-\d\d$/.test(date)||changeDate(date,0)!==date))throw Error('Check title, views and date on row '+(i+2)+'. Use YYYY-MM-DD.')
    const item:RecordItem={...emptyRecord(),id:uid(),date,name:r[title].slice(0,180),views:n(r[views]),group:get('group').toLowerCase()==='reference'?'Reference':'Mine',
      hook:get('hook','opening').slice(0,440),baseline:n(get('baseline','average')),link:get('link','url','permalink').slice(0,1000),
      likes:n(get('likes')),shares:n(get('shares')),saves:n(get('saves','saved'))}
    return item
  })
}
export function Insights(p:DeskProps&{strategy:boolean;write:(idea:string,ref:string)=>void}){
  const [v,set,discard,dirty]=useDraft(drafts.Results,emptyRecord())
  const [group,filter]=useState<RecordItem['group']|'Both'>('Both')
  const [error,report]=useState('')
  const [remove,confirm]=useState('')
  const [imports,check]=useState<ReturnType<typeof reviewRows>>([])
  const selected=imports.filter(r=>r.include).map(r=>r.item)
  const records=p.desk.library?.results||[]
  useEffect(()=>{
    // A conflict can reload the desk while the CSV review is still open.
    check(old=>old.length?reviewRows(records,old.map(r=>r.item),old):old)
  },[p.desk.library?.results])
  const isEdit=records.some(r=>r.id===v.id)
  const ranked=measure(records).filter(r=>group==='Both'||r.group===group)
  const [count,show]=useState(12)
  async function save(){
    if(p.busy||!v.name.trim())return
    const item={...v,id:v.id||uid(),name:v.name.trim()}
    if(await updateLibrary(p,{results:[item,...records.filter(r=>r.id!==item.id)]}))discard()
  }
  async function importRows(){
    if(await updateLibrary(p,{results:[...selected,...records]}))check([])
  }
  function number(key:'views'|'likes'|'shares'|'saves'|'baseline',label:string){
    return <label>{label}<input min="0" max="9999999999999" step="1" type="number" value={v[key]||''} placeholder="0" onChange={e=>set({...v,[key]:+e.target.value})}/></label>
  }
  async function read(file:File){
    try{
      if(file.size>2_000_000)throw Error('Choose a CSV smaller than 2 MB.')
      check(reviewRows(records,csv(await file.text())));report('')
    }catch(e){report(String(e))}
  }
  const best=ranked.find(r=>r.ratio!==null)
  return <Page title={p.strategy?'Strategist':'Results'} subtitle="Use your post data or reference metrics. Links stay as notes on your computer.">
    <div className="tool-grid insights">
      <section className="panel field-guide">
        {p.strategy&&<><h2>Start with the evidence</h2>
          <p>{best?best.name+' reached '+best.ratio!.toFixed(2)+'× its comparison average. Try its opening structure with a different subject.':'Enter a post and its typical views, or add two posts in the same group.'}</p>
          <div className="pills">{p.desk.profile.proof?.split(/\n+/).filter(Boolean).slice(0,4).map((s,i)=><button key={i} onClick={()=>p.go('Brain')}>{s.slice(0,68)}</button>)}</div>
          {best&&<button className="primary" onClick={()=>p.write(best.name,best.hook)}>Use this in Scriptwriter</button>}
          <hr/></>}
        <form className="field-guide" inert={p.busy} onSubmit={e=>{e.preventDefault();void save()}}>
          <h2>{isEdit?'Update a result':'Record a post'}</h2>
          <Choose values={['Mine','Reference'] as const} label="Post group" value={v.group} on={group=>set({...v,group})}/>
          <label>Post title<input required maxLength={180} value={v.name} onChange={e=>set({...v,name:e.target.value})}/></label>
          <label>First line or opening shot<textarea rows={2} maxLength={440} value={v.hook} onChange={e=>set({...v,hook:e.target.value})}/></label>
          <label>Reference link<input maxLength={1000} type="url" placeholder="Optional" value={v.link} onChange={e=>set({...v,link:e.target.value})}/></label>
          <div className="duo"><label>Post date<input type="date" value={v.date} onChange={e=>set({...v,date:e.target.value})}/></label>{number('views','Views')}{number('baseline','Typical views')}{number('saves','Saves')}{number('shares','Shares')}{number('likes','Likes')}</div>
          <div className="line wrap"><button className="primary" disabled={p.busy||!v.name.trim()}><Save/>{isEdit?'Update':'Add result'}</button>{dirty&&<button type="button" disabled={p.busy} onClick={discard}>Discard draft</button>}</div>
          {dirty&&<small>Save or discard this draft to edit another post.</small>}
        </form>
        <details><summary>Import results from CSV</summary>
          <p>Use title and views, plus optional date (YYYY-MM-DD), hook, link, baseline, saves, shares, likes and group (Mine or Reference). Review matching links or title and date pairs before importing.</p>
          <input aria-label="Import results CSV" disabled={p.busy} type="file" accept=".csv" onChange={e=>{const f=e.target.files?.[0];if(f)void read(f);e.target.value=''}}/>
          {error&&<small role="alert">{error}</small>}
        </details>
        {imports.length>0&&<Modal title="Review CSV" close={()=>{if(!p.busy)check([])}}><div className="field-guide">
          <strong aria-live="polite">{selected.length} of {imports.length} selected · {imports.filter(r=>r.match).length} possible duplicates</strong>
          <small>Check a matching row to keep both posts. Importing adds entries and leaves existing posts unchanged.</small>
          <div className="line wrap">
            <button disabled={p.busy} onClick={()=>check(imports.map(r=>({...r,include:!r.match})))}>New only</button>
            <button disabled={p.busy} onClick={()=>check(imports.map(r=>({...r,include:true})))}>Select all</button>
            <button disabled={p.busy} onClick={()=>check(imports.map(r=>({...r,include:false})))}>Clear</button>
          </div>
          <div className="csv-rows">{imports.map(({item,match,include},i)=>
            <label className="row-label" key={item.id}>
              <input type="checkbox" checked={include} disabled={p.busy} onChange={()=>check(imports.map((row,j)=>j===i?{...row,include:!include}:row))}/>
              <span>{i+2}. {item.name}
                <small>{item.group} · {item.date||'Undated'} · {item.views.toLocaleString()} views</small>
                {item.link&&<small>{item.link}</small>}
                {match&&<strong>{match}</strong>}
              </span>
            </label>)}</div>
          <button className="primary" disabled={p.busy||!selected.length} onClick={importRows}>Import {selected.length} selected</button>
        </div></Modal>}
      </section>
      <section className="panel field-guide">
        <h2>Outliers by views</h2>
        <Choose label="Show posts" values={['Both','Mine','Reference'] as const} value={group} on={v=>{filter(v);show(12)}}/>
        <small>Each multiple compares views with the supplied average, or the other posts in the same group. The score is 100 × views ÷ (views + average). An average post scores 50. Missing baselines stay unranked.</small>
        {!ranked.length&&<p>Add a result or import a CSV to compare what worked.</p>}
        {ranked.slice(0,count).map((r,i)=><article className="ranked" key={r.id}>
          <div className="line"><small>{r.group} · {r.date||'Undated'}</small><strong>{r.score===null?'Unranked':r.score+' / 100'}</strong></div>
          <h3>{i+1}. {r.name}</h3>
          {r.hook&&<p>{r.hook}</p>}
          <p>{r.views.toLocaleString()} views {r.ratio!==null?'· '+r.ratio.toFixed(2)+'× average':''}</p>
          {r.score!==null&&<progress value={r.score} max="100"/>}
          <small>{r.likes} likes · {r.saves} saves · {r.shares} shares</small>
          <div className="line wrap"><button className="soft" onClick={()=>p.write(r.name,r.hook)}>Draft from this</button>
            <button disabled={dirty||p.busy} aria-label={'Edit '+r.name} onClick={()=>{confirm('');set(records.find(item=>item.id===r.id));document.querySelector('.insights form')?.scrollIntoView({block:'start'})}}><PenLine/></button>
            <button disabled={v.id===r.id} aria-label={'Remove '+r.name} onClick={()=>confirm(r.id)}><Trash2/></button></div>
          {remove===r.id&&<div className="line"><button onClick={()=>confirm('')}>Cancel</button><button disabled={p.busy||v.id===r.id} onClick={()=>updateLibrary(p,{results:records.filter(i=>i.id!==r.id)})}>Remove result</button></div>}
        </article>)}
        {count<ranked.length&&<button onClick={()=>show(count+12)}>Show more</button>}
      </section>
    </div>
  </Page>
}

export function Business(p:DeskProps&{accounts:boolean}){
  const accounts=p.desk.library?.accounts||[]
  const partners=p.desk.library?.deals||[]
  const [account,set,clearAccount,accountDirty]=useDraft(drafts.Accounts,{id:'',handle:'',url:'',focus:''})
  const [deal,change,clearDeal,dealDirty]=useDraft(drafts.Partners,{id:'',name:'',task:'',due:'',fee:'',stage:'Inquiry'})
  const dirty=p.accounts?accountDirty:dealDirty
  const current=p.accounts?account.id:deal.id
  const [remove,check]=useState('')
  async function store(){
    if(p.busy)return
    if(p.accounts){
      if(await updateLibrary(p,{accounts:[{...account,id:account.id||uid()},...accounts.filter(a=>a.id!==account.id)]}))clearAccount()
    }else if(await updateLibrary(p,{deals:[{...deal,id:deal.id||uid()},...partners.filter(a=>a.id!==deal.id)]}))clearDeal()
  }
  const list=p.accounts?accounts:partners
  return <Page title={p.accounts?'Social accounts':'Brand deals'} subtitle={p.accounts?'Keep account names and content plans together. No sign-in or passwords.':'Keep deliverables, dates and agreed fees on your computer.'}>
    <div className="tool-grid">
      <form className="panel field-guide" inert={p.busy} onSubmit={e=>{e.preventDefault();void store()}}>
        {p.accounts?<><h2>Channel notes</h2>
          <label>Account<input required maxLength={80} value={account.handle} onChange={e=>set({...account,handle:e.target.value})}/></label>
          <label>Profile link<input type="url" maxLength={500} value={account.url} onChange={e=>set({...account,url:e.target.value})}/></label>
          <label>Content focus<textarea rows={4} maxLength={1500} value={account.focus} onChange={e=>set({...account,focus:e.target.value})}/></label>
        </>:<><h2>Partnership</h2>
          <label>Brand<input required maxLength={140} value={deal.name} onChange={e=>change({...deal,name:e.target.value})}/></label>
          <label>Deliverables<textarea required maxLength={2500} rows={4} value={deal.task} onChange={e=>change({...deal,task:e.target.value})}/></label>
          <label>Next deadline<input type="date" value={deal.due} onChange={e=>change({...deal,due:e.target.value})}/></label>
          <label>Fee and currency<input maxLength={100} value={deal.fee} onChange={e=>change({...deal,fee:e.target.value})}/></label>
          <label>Stage<select value={deal.stage} onChange={e=>change({...deal,stage:e.target.value})}>{['Inquiry','Agreed','Filming','In review','Invoiced','Closed'].map(k=><option key={k}>{k}</option>)}</select></label>
        </>}
        <button disabled={p.busy} className="primary"><Check/>Save details</button>
        {dirty&&<><button type="button" disabled={p.busy} onClick={p.accounts?clearAccount:clearDeal}>Discard draft</button>
          <small>Save or discard this draft to edit another entry.</small></>}
      </form>
      <section className="panel field-guide"><h2>Saved locally</h2>{!list.length&&<p>Your saved {p.accounts?'accounts':'partnerships'} will appear here.</p>}
        {list.map(item=><article key={item.id} className="ranked">
          <strong>{'handle'in item?item.handle:item.name}</strong>
          <p className="selectable">{'focus'in item?item.focus+' '+item.url:item.task}</p>
          {'due'in item&&<small>{item.due} · {item.stage} · {item.fee}</small>}
          <div className="line wrap">
            <button disabled={p.busy||dirty} className="soft" onClick={()=>{check('');'handle'in item?set(item):change(item)}}><PenLine/>Edit</button>
            <button onClick={()=>p.plan('topic','Reel','', 'handle'in item?{...newIdea(''),account:item.handle}:{...newIdea(item.name),date:item.due,angle:item.task.slice(0,500)})}><Plus/>Project</button>
            <button disabled={current===item.id} aria-label="Remove" onClick={()=>check(item.id)}><Trash2/></button>
          </div>
          {remove===item.id&&<div className="line"><button onClick={()=>check('')}>Cancel</button><button disabled={p.busy} onClick={()=>void updateLibrary(p,p.accounts?{accounts:accounts.filter(a=>a.id!==item.id)}:{deals:partners.filter(a=>a.id!==item.id)})}>Remove entry</button></div>}
        </article>)}
      </section>
    </div>
  </Page>
}
