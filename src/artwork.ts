import { invoke } from '@tauri-apps/api/core'
import { frameAt } from './Shelf'
export const palettes = ['#FFFFFF','#FAE7CA','#FFD875','#F8A569','#EE705D','#DD466E','#BA84D7',
  '#E0F8FA','#ACE4D3','#96D58B','#C6E05D','#5CC4D2','#72A6F9','#ADB8FF',
  '#C9B79F','#987551','#7E443C','#742747','#604696','#264B87','#10564B',
  '#242328','#393C49','#304243','#68635D','#96948D','#DAD8CE','#000000']
export const fonts = {
  Sans:'"Segoe UI Variable","Segoe UI",Arial',
  Serif:'Georgia,"Times New Roman"',
  Display:'Impact,"Arial Black"',
  Script:'"Segoe Script","Comic Sans MS"',
  Mono:'Consolas,"Courier New"'
}
export type Family=keyof typeof fonts
export type Artwork = {
  kind:'text'|'photo'|'badge'
  copy:string; source?:string; x:number;y:number;width:number;size:number;ink:string;family:Family
  style:'Clean'|'Marker'|'Slate'|'Outline'
  align:'left'|'center'|'right'; bold:boolean; backdrop:string
}
export type Layer={data:Artwork;start:number;end?:number|null;art:string}
export type Sound={id:string;name:string;gain:number;offset:number;length:number;delay?:number;fade?:number}
export const shapes={'9:16':[1080,1920],'4:5':[1080,1350],'1:1':[1080,1080],'16:9':[1920,1080],'3:4':[1080,1440]}
export type Design={ratio:Exclude<keyof typeof shapes,'3:4'>;fit:'contain'|'cover';mirror:boolean;zoom:number;exposure:number;contrast:number;saturation:number;voice:number;polish?:boolean;audio?:Sound|null;layers:Layer[]}
export const defaultDesign=():Design=>({ratio:'9:16',fit:'cover',mirror:false,zoom:100,exposure:0,contrast:100,saturation:100,voice:100,layers:[]})
export type Task=<T>(label:string,action:()=>Promise<T>)=>Promise<T|undefined>
export function makeLayer(kind:Artwork['kind'],copy:string,source?:string):Layer {
  return {start:0,art:'',data:{kind,copy,source,x:50,y:kind==='badge'?18:kind==='photo'?45:69,width:kind==='photo'?55:82,size:kind==='badge'?48:72,ink:'#ffffff',backdrop:'#18221D',
    family:'Sans',style:kind==='badge'?'Slate':'Clean',align:'center',bold:true}}
}
export const bind=(n:number,lo:number,hi:number)=>Math.min(hi,Math.max(lo,n))
export function canvas(w:number,h:number){
  const el=document.createElement('canvas')
  el.width=w;el.height=h
  return el.getContext('2d')!
}
const pictures=new Map<string,Promise<HTMLImageElement>>()
async function loadImage(src:string){
  const img=new Image()
  img.src=src
  await img.decode()
  return img
}
export async function picture(id:string){
  if(!/^[a-f0-9]{64}$/.test(id))throw Error('Choose that picture again.')
  if(!pictures.has(id)){
    if(pictures.size>=18)pictures.delete(pictures.keys().next().value!)
    pictures.set(id,invoke<string>('open_art',{id}).then(loadImage).catch(e=>{pictures.delete(id);throw e}))
  }
  return pictures.get(id)!
}
export const savePixels=(g:CanvasRenderingContext2D,temporary=false)=>invoke<string>('store_art',{png:g.canvas.toDataURL('image/png'),temporary})
export async function withTemporaryArt<T>(work:()=>Promise<T>){
  // The native job takes ownership at launch. Also clean up if drawing fails before launch.
  try{return await work()}finally{await invoke('clear_temp_art')}
}
export async function takePictures(multiple:boolean,limit=1,small=false,at=0){
  const paths=await invoke<string[]>('pick_files',{kind:'reaction',multiple})
  if(paths.length>limit)throw Error('Choose up to '+limit+' pictures or clips.')
  const result:string[]=[]
  for(const file of paths){
    const img=await loadImage(await frameAt(file,at,small))
    const g=canvas(img.naturalWidth,img.naturalHeight)
    g.drawImage(img,0,0)
    result.push(await savePixels(g))
  }
  return result
}

export function crop(g:CanvasRenderingContext2D,img:HTMLImageElement,x:number,y:number,w:number,h:number,panX=50,panY=50,zoom=100){
  const scale=Math.max(w/img.width,h/img.height)*zoom/100
  const sw=w/scale,sh=h/scale
  g.drawImage(img,(img.width-sw)*panX/100,(img.height-sh)*panY/100,sw,sh,x,y,w,h)
}
function wrap(g:CanvasRenderingContext2D,copy:string,w:number){
  const rows:string[]=[]
  for(const line of copy.split('\n')){
    let buffer=''
    for(const word of line.trim().split(/\s+/)){
      const next=buffer?buffer+' '+word:word
      if(buffer&&g.measureText(next).width>w){rows.push(buffer);buffer=''}
      if(g.measureText(word).width>w){
        for(const c of Array.from(word)){
          if(buffer&&g.measureText(buffer+c).width>w){rows.push(buffer);buffer=''}
          buffer+=c
        }
      }else buffer=buffer?buffer+' '+word:word
    }
    rows.push(buffer)
  }
  return rows
}
export function label(g:CanvasRenderingContext2D,a:Artwork){
  const w=g.canvas.width,h=g.canvas.height
  const width=w*a.width/100
  g.save()
  let size=a.size*Math.min(w,h)/1080
  const setFont=()=>g.font=(a.bold?'800 ':'400 ')+size+'px '+(fonts[a.family]||fonts.Sans)+',"Nirmala UI",sans-serif'
  setFont()
  let lines=wrap(g,a.copy,width)
  while(lines.length*size*1.23>h*.9&&size>14){size*=.93;setFont();lines=wrap(g,a.copy,width)}
  const space=size*1.23
  const cx=bind(w*a.x/100,width/2,w-width/2)
  const cy=bind(h*a.y/100,space*lines.length/2,h-space*lines.length/2)
  g.textBaseline='middle'
  g.textAlign='center'
  g.lineJoin='round'
  lines.forEach((line,i)=>{
    const textWidth=g.measureText(line).width
    const x=cx+(a.align==='left'?-1:a.align==='right'?1:0)*(width-textWidth)/2
    const y=cy+(i-(lines.length-1)/2)*space
    if(line&&(a.style==='Slate'||a.style==='Marker')){
      const marker=a.style==='Marker'
      g.fillStyle=a.backdrop
      g.beginPath()
      g.roundRect(x-textWidth/2-size*.19,y-size*(marker?.07:.6),textWidth+size*.38,size*(marker?.59:1.2),size*.13)
      g.fill()
    }
    if(a.style==='Outline'){
      g.lineWidth=size*.13
      g.strokeStyle=a.backdrop
      g.strokeText(line,x,y)
    }
    if(a.style==='Clean'){g.shadowColor='#000000a6';g.shadowBlur=size*.14;g.shadowOffsetY=size*.04}
    g.fillStyle=a.ink
    g.fillText(line,x,y)
  })
  g.restore()
}
export async function paintLayer(g:CanvasRenderingContext2D,a:Artwork){
  if(a.kind==='photo'&&a.source){
    const image=await picture(a.source)
    const width=g.canvas.width*a.width/100,height=width*image.height/image.width
    g.drawImage(image,g.canvas.width*a.x/100-width/2,g.canvas.height*a.y/100-height/2,width,height)
  }else label(g,a)
}

export async function rasterize(design:Design,frames:number,temporary=false){
  const [w,h]=shapes[design.ratio]
  const layers:Layer[]=[]
  for(const layer of design.layers){
    if(layer.start>=frames||layer.end!=null&&(layer.end<=layer.start||layer.end>frames))throw Error('Adjust the layer times to fit the edited video.')
    if(layer.data.kind!=='photo'&&!layer.data.copy.trim())throw Error('Write something in each text layer or remove it.')
    if(layer.art){layers.push(layer);continue}
    const g=canvas(w,h)
    await paintLayer(g,layer.data)
    layers.push({...layer,art:await savePixels(g,temporary)})
  }
  return {...design,layers}
}
export function swatchStyle(d:Design){
  return {objectFit:d.fit,transform:'scale('+(d.mirror?-1:1)*d.zoom/100+','+d.zoom/100+')',
    filter:'brightness('+(100+d.exposure)+'%) contrast('+d.contrast+'%) saturate('+d.saturation+'%)'}
}
export function point(e:React.PointerEvent<HTMLElement>){
  const r=e.currentTarget.getBoundingClientRect()
  return [Math.round(bind((e.clientX-r.left)*100/r.width,0,100)),Math.round(bind((e.clientY-r.top)*100/r.height,0,100))]
}

