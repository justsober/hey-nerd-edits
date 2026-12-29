import type {Design,Sound} from './artwork'
import type {Idea,Room,DeskData,Plan} from './Desk'
import type {SlideSet} from './Slides'
import type {ScriptSession} from './Writing'
export type RecordItem={
  id:string;name:string;date:string;views:number;baseline:number;link:string;hook:string;
  saves:number;shares:number;likes:number;group:'Mine'|'Reference'
}
export type Partner={id:string;name:string;task:string;due:string;fee:string;stage:string}
export type Snapshot={name:string;key:string;created:string;design:Design}
export type OpeningSet={intro:string;introTime:number}
export type Library={
  writing:ScriptSession
  trials:Record<string,OpeningSet>
  decks:SlideSet[]
  tracks:Sound[]
  looks:Snapshot[]
  results:RecordItem[]
  deals:Partner[]
  hooks:string[]
  accounts:{id:string;handle:string;focus:string;url:string}[]
}
export type Save=(update:DeskData)=>Promise<boolean>
export type DeskProps={desk:DeskData;save:Save;plan:Plan;go:(to:Room)=>void;busy:boolean;notify:(s:string)=>void}
export const uid=():string=>crypto.randomUUID()
export const localDay=(d=new Date())=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')
export function changeDate(d:string,n:number){
  const day=new Date(d+'T12:00:00')
  day.setDate(day.getDate()+n)
  return localDay(day)
}
export const status=(i:Idea)=>i.status|| (i.date?'Planned':i.script?'Draft':'Idea')
export const statuses=['Idea','Draft','Ready','Planned','Posted']
export const newIdea=(topic:string,format='Reel'):Idea=>({id:uid(),topic,format,angle:'',script:'',date:'',hooks:''})
export function updateLibrary({desk,save}: Pick<DeskProps,'desk'|'save'>,data:Partial<Library>){
  return save({...desk,library:{...desk.library,...data}})
}
type ReviewRow={item:RecordItem;match?:string;include:boolean}
export function reviewRows(saved:RecordItem[],rows:RecordItem[],previous?:ReviewRow[]):ReviewRow[]{
  const key=(r:RecordItem)=>JSON.stringify([r.group,...(r.link?[r.link.trim()]:[r.date,r.name.trim().toLowerCase()])])
  const known=new Map(saved.map(r=>[key(r),'Already in Results']))
  return rows.map((item,i)=>{
    const k=key(item)
    const match=known.get(k)
    if(!match)known.set(k,'Matches CSV row '+(i+2))
    const before=previous?.[i]
    return {item,match,include:before?.item===item&&before.match===match?before.include:!match}
  })
}
export function measure(items:RecordItem[]){
  const totals={Mine:{views:0,n:0},Reference:{views:0,n:0}}
  for(const r of items){totals[r.group].views+=r.views;totals[r.group].n++}
  return items.map(item=>{
    const peers=totals[item.group]
    const base=item.baseline||(peers.views-item.views)/Math.max(1,peers.n-1)
    const ratio=base?item.views/base:null
    const score=ratio===null?null:Math.round(100*ratio/(1+ratio))
    return {...item,base,ratio,score}
  }).sort((a,b)=>(b.ratio??-1)-(a.ratio??-1)||b.views-a.views)
}
export async function copyText(text:string,notify:(s:string)=>void){
  try{await navigator.clipboard.writeText(text);notify('Copied to clipboard.')}
  catch{notify('Clipboard unavailable. Select and copy the text.')}
}

