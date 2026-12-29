import { test } from 'node:test'
import assert from 'node:assert/strict'
import { advance, arrange, chosenShot, clock, decide, duration, hasRender, initial, keepAll, plan, presets, rows, shotBoundaries, toEdited, toSource } from '../src/edit.ts'

const a = { start: 34, end: 56 }
const b = { start: 94, end: 116 }
const peaks = Array.from({length: 150}, (_, i) => i % 60 >= 30 ? 0 : .4)

test('Video Cut leaves silence intact until Auto Trim, with manual cuts and protections retained', () => {
  const full = plan(peaks,{...initial(peaks),manual_only:true})
  assert.deepEqual(full.cuts,[])
  const lock = decide(peaks,full,'protect',b)
  const manual = decide(peaks,lock,'manual',{start:14,end:40})
  assert.deepEqual(manual.cuts,[{start:14,end:40}])
  const auto = plan(peaks,{...manual,...presets.Balanced,manual_only:false})
  assert.deepEqual(auto.cuts,[{start:14,end:a.end}])
  assert.deepEqual(auto.protected,[b])
  assert.deepEqual(plan(peaks,{...auto,manual_only:true}),manual)
})

test('Magic Eraser areas keep their source times across speech cuts, undo, redo and trim', () => {
  const base = plan(peaks,{...initial(peaks),manual_only:true})
  const box = {x:120,y:800,w:1000,h:700,solid:true,start:64,end:84}
  const state = advance({past:[],current:base,future:[]},{...base,masks:[box]})
  assert.equal(hasRender(base),false)
  assert.equal(hasRender(state.current),true)
  const cut = decide(peaks,state.current,'manual',{start:20,end:31})
  const recut = plan(peaks,{...cut,manual_only:false})
  assert.deepEqual(recut.masks,[box])
  assert.equal(toEdited(box.start,recut.cuts),31)
  assert.deepEqual(advance(advance(state,'undo'),'redo').current,state.current)
  const restored = JSON.parse(JSON.stringify(recut))
  assert.deepEqual(plan(peaks,restored),recut)
})

test('a single clip can take colour or framing from a reference without any cutaways', () => {
  const clip = montage(150,[],{frames:80,cuts:[],look:{samples:24}})
  const edit = arrange(clip,initial(Array(150).fill(.5)))
  assert.deepEqual(edit.inserts,[])
  for(const options of [{color:true},{framing:true}]) {
    assert.equal(hasRender(edit,{...clip.montage,options}),true)
  }
  assert.equal(hasRender(edit,{...clip.montage,options:{pacing:true}}),false)
})

function montage(frames, cues, recipe = null) {
  return {frames, montage: {
    assets: cues.map((cue,i) => ({name: `B${i}.png`, cue})), recipe, speech:'scanned',
  }}
}

test('speech cues follow the edited clock and references place unmatched visuals', () => {
  const clip = montage(360, [null, 90], {frames:300, cuts:[60,160,220]})
  const source = Array(360).fill(.4)
  const edit = {...initial(source), cuts:[{start:5, end:35}]}
  const auto = arrange(clip, edit)
  assert.equal(auto.inserts[0].reason, 'speech')
  assert.equal(auto.inserts[0].index, 1)
  assert.equal(auto.inserts[0].start, 60)
  assert.deepEqual(auto.inserts[1], {index:0, start:160, end:220, reason:'reference'})
  assert.deepEqual(arrange(clip,JSON.parse(JSON.stringify(auto))), auto)
  const removed = arrange(clip, {...edit, cuts:[{start:70,end:100}]})
  assert(!removed.inserts.some(p => p.reason === 'speech'))
})

test('B-roll renders without pause cuts, with hide, undo and restore', () => {
  const clip = montage(150,[null], {frames:80, cuts:[]})
  const plain = initial(Array(150).fill(.3))
  assert.equal(hasRender(plain),false)
  assert.equal(arrange({frames:150,montage:null}, plain), plain)
  const current = arrange(clip,plain)
  assert.equal(current.inserts[0].reason,'spacing')
  assert.equal(hasRender(current),true)
  const hidden = arrange(clip,{...current,hidden:[0]})
  assert.deepEqual(hidden.inserts,[])
  assert.equal(hasRender(hidden),false)
  const state = advance({current,past:[],future:[]},hidden)
  assert.deepEqual(advance(state,'undo').current,current)
  assert.deepEqual(arrange(clip,{...hidden,hidden:[]}).inserts,current.inserts)
  assert.deepEqual(arrange(montage(12,[null]),initial(Array(12).fill(.3))).inserts,[])
})

test('reference repeats across longer edits while locks and spacing survive replanning', () => {
  const clip = montage(600,[null,null,null],{frames:150,cuts:[60,105]})
  const current = arrange(clip,initial(Array(600).fill(.4)))
  assert.equal(current.inserts.length,3)
  assert(current.inserts.every(p=>p.reason==='reference' && [60,105].includes(p.start%150)))
  assert(current.inserts.at(-1).start>300)
  const edit = {...current, cuts:[{start:30,end:60}],protected:[{start:180,end:300}]}
  for (const p of arrange(clip,edit).inserts) assert(p.end <= 150 || p.start >= 270)
  assert.deepEqual(arrange(clip,{...current,protected:[{start:0,end:600}]}).inserts,[])
})

test('short clips reserve enough room for each visual and a return to the speaker', () => {
  const edit = arrange(montage(55,[null,null]), initial(Array(55).fill(.2)))
  assert.deepEqual(edit.inserts.map(p => [p.start,p.end]), [[8,23],[33,48]])
})

test('one style can be used for color without copying timing, including a plain A-roll', () => {
  const recipe={frames:300,cuts:[45],look:{transitions:[{kind:'dissolve', start:147,end:153}]}}
  assert.deepEqual(shotBoundaries(recipe),[45,150])
  const clip=montage(300,[null],recipe)
  clip.montage.options={color:true,pacing:false,framing:false}
  const plain=initial(Array(300).fill(.3))
  assert.equal(arrange(clip,plain).inserts[0].reason,'spacing')
  assert.equal(hasRender(plain,clip.montage),true)
  clip.montage.options={color:false,pacing:true,framing:false}
  assert.equal(hasRender(plain,clip.montage),false)
  assert.equal(arrange(clip,plain).inserts[0].start,150)
  clip.montage.captioned=true
  assert.equal(hasRender(plain,clip.montage),true)
})

test('a stronger visible text match wins over a generic color at the same spoken word', () => {
  const clip=montage(300,[140,140])
  clip.montage.assets[0].detail={evidence:{score:18,term:'blue',kind:'visual'}}
  clip.montage.assets[1].detail={evidence:{score:135,term:'metro',kind:'text'}}
  const edit=arrange(clip,initial(Array(300).fill(.4)))
  assert.equal(edit.inserts.find(p=>p.reason==='speech').index,1)
  assert.equal(edit.inserts.find(p=>p.index===0).reason,'spacing')
})

test('close speech cues reserve their own time, including the opening and final words', () => {
  const clip = montage(900,[2,180,208,899])
  clip.montage.assets[1].detail={evidence:{score:100}}
  clip.montage.assets[2].detail={remaining:19}
  const edit=arrange(clip,initial(Array(900).fill(.3)))
  assert.deepEqual(edit.inserts.map(p => [p.start,p.end]), [[2,92],[180,198],[208,227],[885,900]])
  assert(edit.inserts.every(p=>p.reason==='speech'))
})

test('matches only skips collisions, deleted cues, locks and unmatched files', () => {
  const clip = montage(450,[null,140,140,220,300,360],{frames:420,cuts:[55,190,355]})
  clip.montage.options={matchesOnly:true,pacing:true}
  clip.montage.assets[2].detail={evidence:{score:120}}
  const edit=arrange(clip,{...initial(Array(450).fill(.3)),
    cuts:[{start:210,end:250}],protected:[{start:290,end:330}]})
  assert.deepEqual(edit.inserts.map(p=>[p.index,p.start,p.end]), [[2,140,190],[5,320,355]])
  assert(edit.inserts.every(p=>p.reason==='speech'))
})

test('a protected or removed cue can use a later mention without stealing another primary match', () => {
  const clip=montage(500,[90,200])
  clip.montage.assets[0].detail={evidence:{score:100, alternatives:[140,200,300]}}
  const edit=arrange(clip,{...initial(Array(500).fill(.3)),
    cuts:[{start:75,end:105}],protected:[{start:120,end:155}]})
  assert.deepEqual(edit.inserts.map(p=>[p.index,p.start,p.reason]),[[1,170,'speech'],[0,270,'speech']])
})

test('choose an alternate video scene when a photo has only one matching moment', () => {
  const clip = montage(450, [65,65])
  const [video, photo] = clip.montage.assets
  const cut = {start:100,end:160}
  const base = {...initial(Array(450).fill(.4)),cuts:[cut]}
  video.detail = {offset:0, remaining:90, evidence:{frame:65,score:135,term:'delhi'}}
  video.alternates = [{offset:90, remaining:20, evidence:{frame:250,score:90,term:'mumbai'}}]
  photo.detail = {offset:0, evidence:{frame:65,score:90,term:'delhi'}}
  clip.montage.options = {matchesOnly:true}
  const edit = arrange(clip,base)
  assert.deepEqual(edit.inserts.map(p=>[p.index,p.start,p.reason]), [[1,65,'speech'],[0,190,'speech']])
  const chosen = chosenShot(video,edit.inserts[1])
  assert.equal(chosen.evidence.term,'mumbai')
  assert.equal(chosen.offset,90)
  assert.equal(edit.inserts[1].end,210)
  assert.deepEqual(arrange(clip,JSON.parse(JSON.stringify(edit))),edit)
  const hidden = arrange(clip,{...edit,hidden:[1]})
  assert.equal(chosenShot(video,hidden.inserts[0]).offset,0)
  const locked = arrange(clip,{...edit,protected:[{start:230,end:270}]})
  assert.deepEqual(locked.inserts.map(p=>[p.index,p.start]),[[0,65]])
  assert.deepEqual(advance(advance({past:[],future:[],current:edit},hidden),'undo').current,edit)
})

test('optimize several competing scenes and skip a deleted primary mention', () => {
  const clip = montage(520,[60,125,60,245])
  clip.montage.options = {matchesOnly:true}
  const option = (frame,score) => ({evidence:{frame,score}})
  const [a,b,c,d] = clip.montage.assets
  a.detail=option(60,130); a.alternates=[option(125,115)]
  b.detail=option(125,110); b.alternates=[option(185,95)]
  c.detail=option(60,90)
  d.detail=option(245,95); d.alternates=[option(350,85)]
  const edit=arrange(clip,{...initial(Array(520).fill(.6)),cuts:[{start:230,end:260}]})
  assert.deepEqual(edit.inserts.map(p=>[p.index,p.alt,p.start]),
    [[2,undefined,60],[0,0,125],[1,0,185],[3,0,320]])
})

test('a photo can identify a video for a later mention without claiming the same moment', () => {
  for (const photo of [0,1]) {
    const clip=montage(320,[60,60])
    clip.montage.options={matchesOnly:true}
    const assets=clip.montage.assets
    assets[photo].detail={evidence:{score:53,term:'अयोध्या',kind:'filename',alternatives:[185]}}
    assets[1-photo].detail={offset:30,remaining:30,evidence:{score:50,term:'अयोध्या',kind:'shared',alternatives:[185]}}
    const edit=initial(Array(320).fill(.4))
    const result=arrange(clip,edit)
    assert.deepEqual(result.inserts.map(p=>[p.index,p.start]), [[photo,60],[1-photo,185]])
    assert.equal(result.inserts[1].end,215)
    assert.deepEqual(arrange(clip,{...edit,protected:[{start:160,end:230}]}).inserts.map(i=>i.index),[photo])
  }
})

test('dense inserts never overlap, exceed the edit, or obscure protected frames', () => {
  const levels = Array.from({length:820},(_,i) => i%105 < 26 ? 0 : .6)
  const clip = montage(820,[45,46,null,210,330,405,null,null,null,120,80,null],{frames:155,cuts:[15,42,51,82,96]})
  let edit = initial(levels)
  for (let n=0;n<84;n++) {
    const start = n*43%760
    const action = ['manual','protect','keep','unprotect'][n%4]
    edit = arrange(clip,decide(levels,edit,action,{start,end:start+55}))
    const placed = edit.inserts
    assert.equal(new Set(placed.map(p=>p.index)).size,placed.length)
    for (const [i,p] of placed.entries()) {
      assert(p.start>=0 && p.end<=820-duration(edit.cuts))
      assert(p.end-p.start >= 15 && p.end-p.start <= 90)
      assert(!i || placed[i-1].end+10<=p.start)
      for(let at=p.start;at<p.end;at++){
        const source = toSource(at,edit.cuts)
        assert(!edit.protected.some(s => s.start<=source && source<s.end))
      }
    }
  }
})

test('find two quiet gaps, protect one, save, reopen and review', () => {
  const auto = initial(peaks)
  assert.deepEqual(auto.cuts, [a, b])
  const protectedEdit = decide(peaks, auto, 'protect', a)
  const saved = JSON.parse(JSON.stringify(protectedEdit))
  assert.deepEqual(saved.cuts, [b])
  assert.deepEqual(rows(saved), [{ kind:'protected', ...a }, { kind:'cut', ...b }])
  const kept = decide(peaks, saved, 'keep', b)
  assert.deepEqual(kept.cuts, [])
  assert.deepEqual(decide(peaks, kept, 'cut', b), saved)
  assert.deepEqual(decide(peaks, saved, 'unprotect', a), auto)
  assert.deepEqual(keepAll(peaks, saved).protected, [a])
  assert.equal(peaks.length - duration(saved.cuts), 128)
})

test('a protected range survives reanalysis, manual selection and overlapping locks', () => {
  let edit = decide(peaks, initial(peaks), 'protect', {start:39, end:48})
  edit = decide(peaks, edit, 'protect', {start:47, end:50})
  edit = decide(peaks, edit, 'cut', {start:16, end:62})
  edit = plan(peaks, {...edit, padding:0})
  assert.deepEqual(edit.protected, [{start:39, end:50}])
  assert.deepEqual(edit.cuts, [{start:16, end:39},{start:50, end:62},{start:90, end:120}])
  const kept = decide(peaks, edit, 'keep', {start:33,end:55})
  assert.deepEqual(kept.cuts.slice(0,2), [{start:16, end:33},{start:55, end:62}])
  assert.deepEqual(rows(kept).map(r => r.kind), ['cut','kept','protected','kept','cut','cut'])
})

test('no automatic deletion of silent, very short or continuous recordings', () => {
  for (const levels of [Array(300).fill(0), Array(300).fill(.9), [.1, 0, .1]]) {
    assert.deepEqual(initial(levels).cuts, [])
  }
  const levels = [...Array(15).fill(0), .3, ...Array(21).fill(0)]
  assert.deepEqual(initial(levels).cuts, [{start:0,end:11},{start:20,end:37}])
  assert.deepEqual(plan(levels, {...initial(levels), gap:24}).cuts, [])
})

test('frame mappings agree with the kept frame sequence across both joins', () => {
  for (const cuts of [[a,b], [{start:0,end:12},b], [a,{start:130,end:150}], []]) {
    const kept = peaks.map((_,i) => i).filter(n => !cuts.some(c => c.start <= n && n < c.end))
    kept.forEach((n,i) => {
      assert.equal(toSource(i,cuts), n)
      assert.equal(toEdited(n,cuts), i)
    })
    assert.equal(toEdited(peaks.length,cuts), kept.length)
  }
  assert.equal(clock(1831), '01:01.03')
})

test('undo restores protected and manual decisions; a new choice clears redo', () => {
  const current = initial(peaks)
  const state = {current, past:[], future:[]}
  const edited = advance(state, decide(peaks,current,'protect',a))
  const undone = advance(edited,'undo')
  assert.deepEqual(undone.current,current)
  assert.deepEqual(advance(undone,'redo'), edited)
  assert.equal(advance(undone,keepAll(peaks,current)).future.length,0)
  assert.equal(advance(state,'undo'),state)
})

test('trim presets and explicit manual cuts survive changing the pause settings', () => {
  const short = [...Array(15).fill(.2),...Array(12).fill(0),...Array(15).fill(.2)]
  assert.equal(initial(short,presets.Gentle).cuts.length,0)
  assert.equal(initial(short,presets.Balanced).cuts.length,0)
  assert.deepEqual(initial(short,presets.Tight).cuts,[{start:17,end:25}])
  const manual = decide(peaks,initial(peaks),'manual',{start:24,end:68})
  assert.deepEqual(plan(peaks,{...manual,gap:60}).cuts,[{start:24,end:68}])
  const locked = decide(peaks,manual,'protect',{start:25,end:31})
  const restored = decide(peaks,locked,'unprotect',{start:25,end:31})
  assert.deepEqual(restored,manual)
})

test('every rendered frame is kept once; no lock can be cut after repeated edits', () => {
  let seed = 2398
  const random = n => (seed = (seed * 48271) % 2147483647) % n
  let edit = initial(peaks)
  for (let i = 0; i < 250; i++) {
    const start = random(peaks.length - 1)
    const end = Math.min(peaks.length, start + 1 + random(40))
    const action = ['manual','keep','cut','protect','unprotect'][random(5)]
    edit = decide(peaks,edit,action,{start,end})
    const sequence = rows(edit)
    assert(sequence.every((s,j) => s.start < s.end && (!j || s.start >= sequence[j-1].end)))
    const retained = peaks.map((_,n) => n).filter(n => !edit.cuts.some(s => n>=s.start && n<s.end))
    assert.equal(retained.length,peaks.length-duration(edit.cuts))
    retained.forEach((source,index) => {
      assert.equal(toEdited(source,edit.cuts),index)
      assert.equal(toSource(index,edit.cuts),source)
    })
  }
})

import { addFiles } from '../src/tray.ts'
import { drafts,pendingDraft } from '../src/drafts.ts'
import { reviewRows,updateLibrary } from '../src/library.ts'

test('unsaved forms survive navigation, unrelated saves and stale completions',async()=>{
  const record={id:'post',name:'Before'}
  const newer={...record,name:'After'}
  drafts.Results.write(record)
  drafts.Hooks.write('Line in progress')
  const first=drafts.Results.read()
  drafts.Results.write(newer)
  drafts.Results.clear(first)
  assert.equal(drafts.Results.read(),newer)
  assert.equal(pendingDraft(false),undefined)
  assert.equal(pendingDraft(true),'Hooks')
  await updateLibrary({desk:{revision:1},save:async()=>true},{hooks:['Pin']})
  assert.equal(drafts.Hooks.read(),'Line in progress')
  drafts.Hooks.clear('Line in progress')
  assert.equal(pendingDraft(true),'Results')
  drafts.Results.clear(newer)
  drafts.Accounts.write({handle:'@one'})
  drafts.Partners.write({name:'Brand'})
  drafts.Accounts.clear(drafts.Accounts.read())
  assert.equal(pendingDraft(true),'Partners')
  drafts.Partners.clear(drafts.Partners.read())
  assert.equal(pendingDraft(true),undefined)
})

test('trial opening changes block recording replacement and keep separate saved sets',async()=>{
  const draft={intro:'New opening',introTime:2.5}
  drafts.Trials.write(draft)
  assert.equal(pendingDraft(false),'Trials')
  let desk={revision:1}
  const save=async next=>{desk=next;return true}
  await updateLibrary({desk,save},{trials:{a:draft}})
  drafts.Trials.clear(draft)
  assert.equal(pendingDraft(false),undefined)
  await updateLibrary({desk,save},{trials:{...desk.library.trials,b:{intro:'Other',introTime:5}}})
  assert.deepEqual(desk.library.trials.a,draft)
  assert.equal(desk.library.trials.b.introTime,5)
})

test('CSV review keeps every row and allows matching posts to be included individually',()=>{
  const saved={name:'News',date:'2026-12-28',link:'',group:'Mine'}
  const url={...saved,link:'https://example.com/post'}
  const rows=[{...saved,name:'NEWS'},url,{...url,name:'Updated'}, {...saved,group:'Reference'}]
  const review=reviewRows([saved],rows)
  assert.deepEqual(review.map(r=>r.item),rows)
  assert.deepEqual(review.map(r=>r.include),[false,true,false,true])
  assert.equal(review[0].match,'Already in Results')
  assert.equal(review[2].match,'Matches CSV row 3')
  review[2].include=true
  assert.deepEqual(review.filter(r=>r.include).map(r=>r.item),rows.slice(1))
  const refreshed=reviewRows([saved,rows[3]],rows,review)
  assert.deepEqual(refreshed.map(r=>r.include),[false,true,true,false])
})

test('a multi-drop takes the first video as main and preserves visual order',()=>{
  const tray=addFiles({main:'',visuals:[]},['A.png','host.MOV','B.mp4','A.PNG','doc.pdf'])
  assert.deepEqual(tray,{main:'host.MOV',visuals:['A.png','B.mp4','doc.pdf']})
  assert.deepEqual(addFiles(tray,['host.mov','B.mp4']),tray)
  assert.deepEqual(addFiles(tray,['B.mp4'],'video'),{main:'B.mp4',visuals:['A.png','doc.pdf']})
})

test('supporting clips can be added before a main recording',()=>{
  const tray=addFiles({main:'',visuals:[]},['a.mov','a.jpg'],'visuals')
  assert.equal(tray.main,'')
  assert.deepEqual(addFiles(tray,['host.mp4'],'video'),{main:'host.mp4',visuals:['a.mov','a.jpg']})
  assert.deepEqual(addFiles(tray,['project.hncut']),{main:'project.hncut',visuals:[]})
})

test('unsupported or oversized batches do not silently discard tray files',()=>{
  const tray={main:'host.mp4',visuals:['slide.png']}
  for(const files of [['project.hncut','video.mov'],['file.exe'],Array.from({length:12},(_,i)=>i+'.jpg')]){
    assert.throws(()=>addFiles(tray,files))
    assert.deepEqual(tray,{main:'host.mp4',visuals:['slide.png']})
  }
})
