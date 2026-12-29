import { useState } from 'react'
import {
  ArrowRight, AudioLines, Check, ChevronLeft, Play, RotateCcw, Shield, ShieldCheck,
  SlidersHorizontal, WandSparkles,
} from 'lucide-react'
import {
  FPS, chosenShot, clock, defaults, duration, keepAll, lengthOf, plan, seconds, toSource,
  type Action, type Clip, type Edit, type Row, type Settings, type Span,
} from './edit'

type Props = {
  clip: Clip
  edit: Edit
  regions: Row[]
  selected: Span | null
  change: (edit: Edit) => void
  choose: (action: Action, span: Span) => void
  jump: (span: Span) => void
  preview: (span?: Span, select?: boolean) => void
}

function CutSettings({clip, edit, change, close}: Pick<Props, 'clip'|'edit'|'change'> & { close: () => void }) {
  const [values, set] = useState<Settings>({
    threshold: edit.threshold, gap: edit.gap, padding: edit.padding,
  })
  const proposal = plan(clip.peaks, {...edit, ...values, manual_only:false})
  const controls = [
    { id: 'threshold', label: 'Silence threshold', min: -60, max: -15, value: `${values.threshold} dB` },
    { id: 'gap', label: 'Minimum pause', min: 6, max: 90, value: seconds(values.gap) },
    { id: 'padding', label: 'Keep on each side', min: 0, max: 12, value: `${Math.round(values.padding / FPS * 1000)} ms` },
  ] as const
  return <>
    <div className="panel-heading">
      <button type="button" title="Back to review" aria-label="Back to review" onClick={close}><ChevronLeft /></button>
      <h2>Cut settings</h2>
      <button type="button" className="reset" onClick={() => set(defaults)}><RotateCcw /> Reset</button>
    </div>
    <div className="settings">
      {controls.map(c => <label key={c.id}>
        <span>{c.label}<output>{c.value}</output></span>
        <input type="range" name={c.id} min={c.min} max={c.max} value={values[c.id]}
          aria-label={c.label} aria-valuetext={c.value}
          onChange={e => set({...values, [c.id]:e.currentTarget.valueAsNumber})} />
      </label>)}
      <p>Apply to enable Auto Trim for quiet audio below the threshold. Protected moments and kept ranges stay in the edit.</p>
      <p className="estimate">{proposal.cuts.length} {proposal.cuts.length === 1 ? 'cut' : 'cuts'}, {seconds(duration(proposal.cuts))} trimmed</p>
    </div>
    <div className="panel-footer">
      <button type="button" className="primary" onClick={() => {change(proposal); close()}}><Check /> Apply settings</button>
    </div>
  </>
}

function Visuals({clip, edit, change, preview}: Pick<Props,'clip'|'edit'|'change'|'preview'>) {
  const montage = clip.montage!
  const hidden = edit.hidden ?? []
  const speech = {
    unavailable: 'Speech matching was unavailable.',
    silent: 'No speech detected.',
    scanned: montage.options?.vision ? 'Compared speech with images, text and filenames.' : 'Matched speech to filenames.',
    off: 'Speech matching is off.',
  }
  const reasons = {speech: 'Speech match', reference: 'Reference cut', spacing: 'Even spacing'}
  return <div className="review-list" aria-label="Review supporting visuals">
    <p className="visual-note">{speech[montage.speech]} {montage.recipe && <>Style from <strong>{montage.recipe.name}</strong>. </>}
      {montage.captioned && 'Captions on. '}
      {montage.options?.vision && montage.available?.ocr === false && 'English text recognition unavailable. '}
      {(montage.options?.vision || montage.options?.framing) && montage.available?.faces === false && 'Face detection unavailable. '}
      Times follow the edited video. Hiding a visual rearranges the others.</p>
    {montage.assets.map((asset, index) => {
      const {name} = asset
      const item = edit.inserts?.find(p => p.index === index)
      const detail = chosenShot(asset, item)
      const excluded = hidden.includes(index)
      const hit = detail?.evidence
      const matched = hit && item?.reason === 'speech'
      const kind = hit && {text:'Visible text', visual:'Scene cue', shared:'Same view as photo', filename:'Filename', description:'File description'}[hit.kind]
      const evidence = matched ? `${kind} · “${hit.term}”` : null
      const toggle = () => change({...edit, hidden: excluded
        ? hidden.filter(i => i !== index) : [...hidden, index].sort((a,b) => a-b)})
      return <div key={index} className="review-row visual-row">
        <button type="button" className="audition" disabled={!item} aria-label={`Preview ${name}`}
          onClick={() => item && preview({
            start: toSource(item.start, edit.cuts), end: toSource(item.end - 1, edit.cuts) + 1
          }, false)}><Play /></button>
        <div>
          <strong title={name}>B{index + 1} · {name}</strong>
          <small title={evidence ?? undefined}>{item ? `${clock(item.start)} · ${evidence ?? reasons[item.reason]}`
            : excluded ? 'Hidden' : montage.options?.matchesOnly
              ? hit ? 'Matched moment unavailable' : 'No speech match'
              : 'No room · hide another visual'}</small>
          {item && detail && detail.samples > 1 && <small>Clip starts at {clock(detail.offset)} · {detail.samples} samples</small>}
        </div>
        <button type="button" onClick={toggle} aria-label={`${excluded ? 'Show' : 'Hide'} ${name}`}>
          {excluded ? 'Show' : 'Hide'}
        </button>
      </div>
    })}
  </div>
}

export function Inspector({clip, edit, regions, selected, change, choose, jump, preview}: Props) {
  const [settings, setSettings] = useState(false)
  const [visuals, setVisuals] = useState(!!clip.montage?.assets.length)
  const removed = duration(edit.cuts)
  const count = edit.cuts.length
  return (
    <aside aria-label={clip.montage ? 'Review edit' : 'Review cuts'} className="inspector">
      {settings ? <CutSettings clip={clip} edit={edit} change={change} close={() => setSettings(false)} /> : <>
        <div className="panel-heading">
          <WandSparkles className="wand" />
          <h2>{clip.montage ? 'Review edit' : 'Review cuts'}</h2>
          <button type="button" className="settings-action" title="Cut settings" aria-label="Cut settings"
            onClick={() => setSettings(true)} disabled={!clip.audio}><SlidersHorizontal /></button>
        </div>
        <div className="summary">
          <dl>
            <div><dt>Original</dt><dd>{clock(clip.frames)}</dd></div>
            <div className="arrow" aria-hidden="true"><dt><ArrowRight /></dt></div>
            <div><dt>Edited</dt><dd>{clock(clip.frames - removed)}</dd></div>
          </dl>
          <p aria-live="polite">{count === 0 ? 'No cuts applied' :
            `${count} ${count === 1 ? 'cut' : 'cuts'} will remove ${seconds(removed)}`}</p>
        </div>
        <div className="review-head">
          {clip.montage?.assets.length ? <div className="modes review-modes" role="group" aria-label="Review">
            <button type="button" aria-pressed={!visuals} onClick={() => setVisuals(false)}>Cuts</button>
            <button type="button" aria-pressed={visuals} onClick={() => setVisuals(true)}>B-roll</button>
          </div> : <h3>Review</h3>}
          {visuals ? <h3>{edit.inserts?.length ?? 0} placed</h3> : count > 0
            ? <button type="button" onClick={() => change(keepAll(clip.peaks, edit))}>Keep all</button>
            : edit.kept.length > 0 && <button type="button" onClick={() => change(plan(clip.peaks, {...edit, kept:[]}))}>Restore cuts</button>}
        </div>
        {visuals ? <Visuals clip={clip} edit={edit} change={change} preview={preview} /> :
        <div className="review-list" aria-label="Review cuts">
          {!regions.length && <div className="no-cuts">
            <AudioLines />
            <h3>{edit.manual_only?'Video Cut':clip.audio ? 'No pauses found' : 'No audio track'}</h3>
            <p>{edit.manual_only?'Drag over the waveform or press I and O. Press X to cut or P to protect your selection.':clip.audio ? 'Adjust the cut settings or drag across the timeline to make a cut.' :
              'Drag across the timeline to cut or protect a range by hand.'}</p>
          </div>}
          {regions.map(r => {
            const locked = r.kind === 'protected'
            const time = clock(r.start)
            const here = selected?.start === r.start && selected.end === r.end
            return <div className={`review-row ${r.kind}${here ? ' selected' : ''}`} key={`${r.start}:${r.end}`}>
              <button type="button" className="audition" title="Play the edit around this moment"
                aria-label={`Preview edit around ${time}`} onClick={() => preview(r)}><Play /></button>
              <button type="button" className="moment" onClick={() => jump(r)}
                title="Show on original timeline" aria-label={`Select ${time} to ${clock(r.end)}`}>
                <strong>{time}</strong>
                <span>{seconds(lengthOf(r))}</span>
              </button>
              {locked ? <span className="locked">Protected</span> :
                <div className="choice" role="group" aria-label={`Decision at ${time}`}>
                  <button type="button" aria-pressed={r.kind === 'cut'} onClick={() => choose('cut',r)}>Cut</button>
                  <button type="button" aria-pressed={r.kind === 'kept'} onClick={() => choose('keep',r)}>Keep</button>
                </div>}
              <button type="button" className="shield" title={locked ? 'Remove protection' : 'Protect moment'}
                aria-pressed={locked} aria-label={`${locked ? 'Unprotect' : 'Protect'} ${time}`}
                onClick={() => choose(locked ? 'unprotect':'protect', r)}>
                {locked ? <ShieldCheck /> : <Shield />}
              </button>
            </div>
          })}
        </div>}
        <div className="panel-footer">
          <button type="button" className="preview-action" onClick={() => preview()} title="Play edited video from the start">
            <Play /> Preview edit
          </button>
        </div>
      </>}
    </aside>
  )
}
