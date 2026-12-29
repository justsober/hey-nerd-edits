export type Tray = {main:string; visuals:string[]}
export const fileName=(p:string)=>p.split(/[\\/]/).at(-1)??p
export const isVideo=(p:string)=>/\.(mov|mp4|m4v|webm|mkv|avi)$/i.test(p)
export const isProject=(p:string)=>/\.hncut$/i.test(p)
export function addFiles(current:Tray, files:string[], role:'video'|'visuals'|'media'='media'):Tray {
  if(!files.length)return current
  if(files.some(isProject)) {
    if(files.length!==1) throw Error('Open a saved project by itself.')
    return {main:files[0],visuals:[]}
  }
  if(files.some(p=>!isVideo(p)&&!/\.(png|jpe?g|webp|pdf)$/i.test(p))) {
    throw Error('Choose a video, JPG, PNG, WebP or PDF. No files were added.')
  }
  const main = role==='video'?files[0]:isProject(current.main)?'':current.main
  const recording = main || (role!=='visuals'&&files.find(isVideo)) || ''
  if(recording&&!isVideo(recording))throw Error('Choose a video for your main recording.')
  const seen = new Set([recording.toLowerCase()])
  const visuals = [...current.visuals,...files].filter(p=>{
    const key=p.toLowerCase()
    if(seen.has(key))return false
    seen.add(key)
    return true
  })
  if(visuals.length>12)throw Error('Choose up to 12 supporting visuals. No files were added.')
  return {main:recording,visuals}
}
