// Assemble notices from the exact dependency tree used by this release.
import { execFileSync } from 'node:child_process'
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { strict as assert } from 'node:assert'

const read=p=>readFileSync(p,'utf8').replace(/\r\n/g,'\n').trim()
const registry=join(process.env.CARGO_HOME,'registry','src')
const crates=join(registry,readdirSync(registry).find(f=>f.startsWith('index.crates.io-')))
const entries=[],notices=new Map()
const licenses=(folder)=>readdirSync(folder,{recursive:true}).filter(f=>/^(licen[sc]e|copying|notice|authors)/i.test(f)&&statSync(join(folder,f)).isFile())
function add(name,license,source,folder,fallback){
  let texts=licenses(folder).map(f=>read(join(folder,f)))
  if(!texts.length&&fallback)texts=[read(fallback)]
  assert(texts.length>0,'Missing notices for '+name)
  entries.push(name+'  |  '+license+'\n'+source)
  for(const text of texts){
    if(!notices.has(text))notices.set(text,[])
    notices.get(text).push(name)
  }
}
for(const name of ['@tauri-apps/api','react','react-dom','scheduler','lucide-react']){
  const folder=resolve('node_modules',name)
  const p=JSON.parse(read(join(folder,'package.json')))
  add(name+' '+p.version,p.license,'https://www.npmjs.com/package/'+name+'/v/'+p.version,folder)
}
const tree=execFileSync('cargo',['tree','--locked','--offline','--manifest-path','src-tauri/Cargo.toml','--prefix','none','--edges','normal','--format','{p}|{l}'],{encoding:'utf8'})
const seen=new Set()
for(const line of tree.split(/\r?\n/)){
  const m=line.match(/^([\w-]+) v([\w.+-]+)[^|]*\|(.+?)(?: \(\*\))?$/)
  if(!m)continue
  const [,name,version,license]=m
  const id=name+'-'+version
  if(seen.has(id))continue
  seen.add(id)
  let fallback
  if(name.startsWith('webview2-com'))fallback='distribution/WebViewBindings-LICENSE.txt'
  if(name==='selectors')fallback=join(crates,'cssparser-0.38.0','LICENSE')
  if(name==='alloc-stdlib')fallback=join(crates,'alloc-no-stdlib-3.0.0','LICENSE')
  add(name+' '+version,license,'https://crates.io/api/v1/crates/'+name+'/'+version+'/download',join(crates,id),fallback)
}
assert(seen.size>100,'Incomplete Rust inventory')
const header=[
  'HEY NERD EDITS   /   THIRD-PARTY SOFTWARE',
  'The following packages are used in the app or its build. Each retains its own license. Unmodified Rust sources, including Mozilla Public License components, are available at the versioned links below. Identical notice texts are grouped.',
  'Microsoft WebView2 is supplied by Microsoft. The application uses the WebView2 loader. Runtime terms and downloads are available at https://developer.microsoft.com/microsoft-edge/webview2/',
  'FFmpeg and FFprobe run as separate programs. These packages contain neither binary. Setup can obtain the Windows Essentials build from https://www.gyan.dev/ffmpeg/builds/ on request. Its GPLv3 license and build notes are kept with the downloaded tools.',
  'Optional features download Python packages from https://pypi.org/ and separate data files from the following projects. They are not part of this package.',
  'Systran Whisper Base  https://huggingface.co/Systran/faster-whisper-base\nOpenCV YuNet  https://github.com/opencv/opencv_zoo/tree/main/models/face_detection_yunet\nRapidOCR English  https://www.modelscope.cn/models/RapidAI/RapidOCR\nPython  https://www.python.org/',
  'COMPONENTS AND SOURCE AVAILABILITY'
]
const out=[...header,...entries.sort(),'NOTICES',...[...notices.entries()].map(([text,packages])=>packages.join(', ')+'\n\n'+text)]
writeFileSync(process.argv[2],out.join('\n\n').replace(/\n/g,'\r\n')+'\r\n','utf8')
console.log('Collected notices for '+entries.length+' components.')
