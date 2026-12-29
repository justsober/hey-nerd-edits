export type Layout='Solo'|'Split'|'Face fit'
export type TypeStyle='Classic'|'Editorial'|'Punch'
export type Composition={
  layout:Layout; mine?:HTMLImageElement; ref?:HTMLImageElement; generated?:HTMLImageElement
  title:string;line:string;style:TypeStyle;size:number;pos:number
  faces?:number[][]; offset:[number,number]; zoom:number
}
type Ctx=CanvasRenderingContext2D
function cover(ctx:Ctx,im:HTMLImageElement,y:number,height:number){
  const s=Math.max(1080/im.width,height/im.height)
  const x=(1080-im.width*s)/2, top=y+(height-im.height*s)/2
  ctx.save();ctx.beginPath();ctx.rect(0,y,1080,height);ctx.clip()
  ctx.drawImage(im,x,top,im.width*s,im.height*s);ctx.restore()
  return {s,x,top}
}
function face(ctx:Ctx,state:Composition){
  if(!state.ref)return
  const {s,x,top}=cover(ctx,state.ref,0,1920)
  if(!state.mine||!state.faces)return
  const [you,target]=state.faces
  const eyes=(a:number[],im:HTMLImageElement)=>{
    const [x1,y1,x2,y2]=[a[4]*im.width,a[5]*im.height,a[6]*im.width,a[7]*im.height]
    return {x:(x1+x2)/2,y:(y1+y2)/2,angle:Math.atan2(y2-y1,x2-x1),d:Math.hypot(x2-x1,y2-y1)}
  }
  const me=eyes(you,state.mine),them=eyes(target,state.ref)
  const patch=document.createElement('canvas')
  patch.width=state.mine.width;patch.height=state.mine.height
  const brush=patch.getContext('2d')!
  brush.drawImage(state.mine,0,0)
  brush.globalCompositeOperation='destination-in'
  brush.translate((you[0]+you[2]*.5)*patch.width,(you[1]+you[3]*.5)*patch.height)
  brush.scale(you[2]*patch.width*.61,you[3]*patch.height*.58)
  const fade=brush.createRadialGradient(0,0,.68,0,0,1)
  fade.addColorStop(0,'#fff');fade.addColorStop(1,'transparent')
  brush.fillStyle=fade;brush.fillRect(-12,-12,24,24)
  ctx.save()
  ctx.translate(x+s*them.x+state.offset[0],top+s*them.y+state.offset[1])
  ctx.rotate(them.angle-me.angle)
  const k=s*them.d/Math.max(1,me.d)*state.zoom
  ctx.scale(k,k);ctx.drawImage(patch,-me.x,-me.y);ctx.restore()
}
function caption(ctx:Ctx,source:string,y:number,state:Composition){
  if(!source.trim())return
  ctx.save()
  const classic=state.style==='Classic', serif=state.style==='Editorial'
  const family=classic?'Impact, "Arial Black"':serif?'Georgia':'"Segoe UI", Arial'
  const words=(classic?source.toUpperCase():source).trim().split(/\s+/)
  let size=state.size, lines:string[]=[]
  while(size>=25){
    ctx.font=(classic?'400 ':serif?'bold italic ':'800 ')+size+'px '+family+', "Nirmala UI", sans-serif'
    lines=[]
    let line=''
    for(const word of words){
      const next=line?line+' '+word:word
      if(line&&ctx.measureText(next).width>895){lines.push(line);line=word}
      else line=next
    }
    lines.push(line)
    if(lines.length<=3&&lines.every(l=>ctx.measureText(l).width<=895))break
    size-=3
  }
  const h=size*1.16
  const block=lines.length*h
  const center=Math.min(1840-block/2,Math.max(85+block/2,y))
  ctx.textAlign='center';ctx.textBaseline='middle';ctx.lineJoin='round'
  lines.forEach((line,index)=>{
    const y=center-block/2+(index+.5)*h
    if(!classic){
      const width=Math.min(895,ctx.measureText(line).width)+54
      ctx.fillStyle=serif?'#F7F4EE':'#661e2b'
      ctx.beginPath();ctx.roundRect(540-width/2,y-h/2-7,width,h+14,14);ctx.fill()
    }else{
      ctx.lineWidth=Math.max(6,size*.105);ctx.strokeStyle='#191718'
      ctx.strokeText(line,540,y,895)
    }
    ctx.fillStyle=serif?'#471c23':'#fff'
    ctx.fillText(line,540,y,895)
  })
  ctx.restore()
}
export function draw(canvas:HTMLCanvasElement,state:Composition,overlayOnly=false){
  canvas.width=1080;canvas.height=1920
  const ctx=canvas.getContext('2d')!
  if(!overlayOnly){
    ctx.fillStyle='#443031';ctx.fillRect(0,0,1080,1920)
    if(state.generated)cover(ctx,state.generated,0,1920)
    else if(state.layout==='Face fit')face(ctx,state)
    else if(state.layout==='Split'){
      if(state.mine)cover(ctx,state.mine,0,960)
      if(state.ref)cover(ctx,state.ref,960,960)
    }else if(state.mine)cover(ctx,state.mine,0,1920)
  }
  caption(ctx,state.title,235+state.pos,state)
  caption(ctx,state.line,1575+state.pos,state)
}
export function imageFrom(src:string):Promise<HTMLImageElement>{
  return new Promise((resolve,reject)=>{
    const image=new Image()
    image.onload=()=>resolve(image)
    image.onerror=()=>reject(Error('Could not load frame.'))
    image.src=src
  })
}

