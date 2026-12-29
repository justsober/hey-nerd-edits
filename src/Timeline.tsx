import { convertFileSrc } from '@tauri-apps/api/core'
import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from 'react'
import { AudioLines, Film, Minus, Plus, Scissors, ShieldCheck, SlidersHorizontal, WandSparkles, X } from 'lucide-react'
import { FPS, clamp, clock, duration, lengthOf, overlaps, seconds, toSource, type Clip, type Edit, type Row, type Span } from './edit'

type Props = {
  clip: Clip
  edit: Edit
  frame: number
  regions: Row[]
  selection: Span | null
  select: (range: Span | null) => void
  seek: (frame: number) => void
  cut: () => void
  protect: () => void
  simple: boolean
  onReview: () => void
}

const ruler = 28
const ticks = [1, 2, 5, 10, 15, 30, 60, 90, 150, 300, 450, 900, 1800, 3600, 9000, 18000, 36000]

// The canvas stays viewport-sized even at maximum zoom on a one-hour clip.
function paint(canvas: HTMLCanvasElement, clip: Clip, edit: Edit, image: HTMLImageElement | null,
  regions: Row[], width: number, offset: number) {
  const w = canvas.clientWidth, h = canvas.clientHeight
  if (!w || h <= ruler || !width) return
  const ratio = window.devicePixelRatio * canvas.getBoundingClientRect().width / w
  canvas.width = Math.round(w * ratio)
  canvas.height = Math.round(h * ratio)
  const ctx = canvas.getContext('2d')!
  ctx.scale(ratio, ratio)
  const styles = getComputedStyle(canvas)
  const color = (key: string) => styles.getPropertyValue(`--color-${key}`).trim()
  const font = styles.getPropertyValue('--font-body')
  const unit = width / clip.frames
  const step = ticks.find(t => unit * t >= 76) ?? ticks.at(-1)!
  const filmH = Math.round((h - ruler) * .49)
  const audioY = ruler + filmH + 4
  ctx.font = `12px ${font}`
  ctx.fillStyle = color('ink-2')
  const sub = step / (step % 5 === 0 ? 5 : 3)
  for (let t = Math.floor(offset / unit / step) * step; t < clip.frames; t += step) {
    const x = Math.round(t * unit - offset)
    if (x > w) break
    if (x < width - offset - 48) ctx.fillText(clock(t, step < FPS), x + (t === 0 ? 8 : 2), 13)
    ctx.fillRect(x, 17, 1, 7)
    ctx.fillStyle = color('tick')
    for (let j = 1; j < step / sub; j++) ctx.fillRect(Math.round(x + j * unit * sub), 21, 1, 3)
    ctx.fillStyle = color('ink-2')
  }
  ctx.fillStyle = color('paper-3')
  ctx.fillRect(0, ruler, w, filmH)
  if (image && image.naturalWidth) {
    const count = Math.max(1, Math.round(width / (filmH * 16 / 9)))
    const cell = width / count
    for (let j = Math.floor(offset / cell); j < Math.min(count, Math.ceil((w + offset) / cell)); j++) {
      const tile = Math.floor((j + .5) / count * clip.tiles)
      const x = Math.round(j * cell - offset)
      ctx.drawImage(image, tile * 128, 0, 128, 72, x, ruler, Math.round((j + 1) * cell - offset) - x, filmH)
    }
  }
  ctx.fillStyle = color('audio-bed')
  ctx.fillRect(0, audioY, w, h - audioY)
  const mid = Math.round((audioY + h) / 2)
  if (clip.audio) {
    ctx.fillStyle = color('wave')
    const stride = Math.max(2, Math.min(5, Math.round(unit)))
    const peak = Math.max(.04, clip.peaks.reduce((a, b) => Math.max(a, b), 0))
    for (let x = -offset % stride; x < w; x += stride) {
      const first = Math.floor((x + offset) / unit)
      const end = Math.min(clip.frames, Math.ceil((x + stride + offset) / unit))
      let value = 0
      for (let n = first; n < end; n++) value = Math.max(value, clip.peaks[n])
      const size = Math.max(1, Math.round(Math.sqrt(value / peak) * (h - mid - 3)))
      ctx.fillRect(x, mid - size, stride - 1, size * 2)
    }
  } else {
    ctx.fillStyle = color('ink-2')
    ctx.fillText('No audio track', 10, mid + 4)
  }
  ctx.textAlign = 'center'
  ctx.font = `600 12px ${font}`
  // Project the insert back onto the source filmstrip. The cut bands below
  // mask the skipped frames when a single visual spans a pause.
  for (const p of edit.inserts ?? []) {
    const start = Math.round(toSource(p.start, edit.cuts) * unit - offset)
    const end = Math.round((toSource(p.end - 1, edit.cuts) + 1) * unit - offset)
    ctx.fillStyle = color('wave')
    ctx.fillRect(start, ruler + 3, end - start, 4)
    if (end - start >= 50 && filmH >= 28) {
      const label = `B${p.index + 1}`
      ctx.fillRect(start, ruler + 5, 36, 18)
      ctx.fillStyle = color('badge-ink')
      ctx.fillText(label, start + 18, ruler + 18)
    }
  }
  for (const span of regions) {
    const left = Math.round(span.start * unit - offset)
    const right = Math.round(span.end * unit - offset)
    if (right < 0 || left > w) continue
    const x = Math.max(0, left), end = Math.min(w, right)
    const mark = color(span.kind)
    ctx.fillStyle = color(`${span.kind}-bed`)
    ctx.fillRect(x, ruler, end - x, h - ruler)
    ctx.strokeStyle = mark
    if (span.kind === 'cut') {
      ctx.save()
      ctx.beginPath()
      ctx.rect(x, ruler, end - x, h - ruler)
      ctx.clip()
      ctx.globalAlpha = .25
      ctx.beginPath()
      for (let i = x - h; i < end; i += 9) {
        ctx.moveTo(i, h)
        ctx.lineTo(i + h - ruler, ruler)
      }
      ctx.stroke()
      ctx.restore()
    }
    ctx.fillStyle = mark
    ctx.fillRect(left, ruler, 2, h - ruler)
    ctx.fillRect(right - 2, ruler, 2, h - ruler)
    ctx.fillRect(x, ruler, end - x, 2)
    const label = span.kind === 'protected' ? 'Protected' : span.kind === 'kept' ? 'Kept' : seconds(lengthOf(span))
    const band = Math.ceil(ctx.measureText(label).width) + 12
    if (band + 4 < end - x && h - audioY >= 22) {
      const cx = Math.round((x + end) / 2)
      ctx.beginPath()
      ctx.roundRect(cx - band / 2, mid - 10, band, 20, 4)
      ctx.fill()
      ctx.fillStyle = color('badge-ink')
      ctx.fillText(label, cx, mid + 4)
    }
  }
}

export function Timeline({ clip, edit, frame, regions, selection, select, seek, cut, protect, simple, onReview }: Props) {
  const scroll = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const drag = useRef<{ x: number; start: number; scrub: boolean } | null>(null)
  const [image, setImage] = useState<HTMLImageElement | null>(null)
  const [viewport, setViewport] = useState({ width: 0, height: 0 })
  const [offset, setOffset] = useState(0)
  const [level, setLevel] = useState(0)
  const zoom = simple ? 1 : 2 ** level
  const width = viewport.width * zoom
  const max = Math.max(1, Math.ceil(Math.log2(clip.frames / FPS / 3)))
  const lock = selection && regions.some(r => r.kind === 'protected' && overlaps(selection, r))
  const cuts = regions.filter(r => r.kind === 'cut')
  const removed = duration(cuts)
  const matched = edit.inserts?.filter(p => p.reason === 'speech').length ?? 0
  useEffect(() => {
    if (!clip.strip) return
    const img = new Image()
    img.onload = () => setImage(img)
    img.src = convertFileSrc(clip.strip)
    return () => { img.onload = null }
  }, [clip.strip])
  useLayoutEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      setViewport({width: entry.target.clientWidth, height: entry.target.clientHeight})
    })
    observer.observe(scroll.current!)
    return () => observer.disconnect()
  }, [])
  useLayoutEffect(() => {
    if (scroll.current) scroll.current.scrollLeft = frame / clip.frames * width - viewport.width / 2
  }, [width])
  useLayoutEffect(() => {
    const node = scroll.current!
    const x = frame / clip.frames * width
    if (!drag.current && (x < node.scrollLeft || x >= node.scrollLeft + viewport.width)) {
      node.scrollLeft = x - viewport.width / 4
    }
  }, [frame])
  useLayoutEffect(() => {
    paint(canvas.current!, clip, edit, image, regions, width, offset)
  }, [clip, edit, image, regions, width, offset, viewport.height])

  function hit(event: PointerEvent<HTMLDivElement>) {
    // The full track's screen rect includes app scale, timeline zoom and scroll offset.
    const rect = event.currentTarget.getBoundingClientRect()
    return clamp(Math.floor((event.clientX - rect.left) / rect.width * clip.frames),clip.frames-1)
  }
  function down(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0 || !width) return
    event.currentTarget.setPointerCapture(event.pointerId)
    const start = hit(event)
    const bounds = canvas.current!.getBoundingClientRect()
    const scrub = simple || (event.clientY-bounds.top)*canvas.current!.clientHeight/bounds.height < ruler
    drag.current = {start, x: event.clientX, scrub}
    const region = regions.find(r => r.start <= start && start < r.end)
    select(scrub || !region ? null : {start: region.start, end: region.end})
    seek(start)
  }
  function move(event: PointerEvent<HTMLDivElement>) {
    const d = drag.current
    if (!d || Math.abs(event.clientX - d.x) < 2) return
    const stop = hit(event)
    if (!d.scrub) select({ start: Math.min(d.start, stop), end: Math.max(d.start, stop) + 1 })
    seek(stop)
  }
  return (
    <section className="timeline" aria-label="Source timeline">
      {simple ? <div className="tools outcome">
        <WandSparkles /><h2>{clip.montage ? 'Auto Edit' : edit.manual_only ? 'Video Cut' : 'Auto Trim'}</h2>
        <span className="divider" />
        <span className="cut-result">{clip.montage
          ? `${edit.inserts?.length ?? 0} of ${clip.montage.assets.length} placed · ${matched} matched to speech · ${seconds(removed)} trimmed`
          : removed
          ? `${cuts.length} ${cuts.length === 1 ? 'cut' : 'cuts'} removed ${seconds(removed)}`
          : clip.audio ? 'No cuts applied. Full recording kept.' : 'No audio track. Full video kept.'}</span>
        <button type="button" className="review-action" onClick={onReview}><SlidersHorizontal />{clip.montage ? 'Review edit' : 'Review cuts'}</button>
      </div> : <div className="tools">
        <h2>Timeline</h2>
        <span className="divider" />
        <button type="button" title="Cut selection (X)" onClick={cut} disabled={!selection || !!lock}>
          <Scissors /> Cut selection
        </button>
        <button type="button" title="Protect selection (P)" onClick={protect} disabled={!selection}>
          <ShieldCheck /> Protect moment
        </button>
        {selection && <button type="button" className="selection-info" onClick={() => select(null)}
          title="Clear selection (Esc)" aria-label="Clear selection">
          {seconds(lengthOf(selection))} <X />
        </button>}
        <div className="zoom">
          <button type="button" aria-label="Zoom out" title="Zoom out" disabled={!level} onClick={() => setLevel(level - 1)}><Minus /></button>
          <input aria-label="Timeline zoom" type="range" min={0} max={max} value={level}
            onChange={e => setLevel(e.currentTarget.valueAsNumber)} />
          <button type="button" aria-label="Zoom in" title="Zoom in" disabled={level >= max} onClick={() => setLevel(level + 1)}><Plus /></button>
          <button type="button" className="fit" title="Fit timeline" onClick={() => setLevel(0)} disabled={!level}>Fit</button>
        </div>
      </div>}
      <div className="track-grid">
        <div className="lanes" aria-hidden="true"><Film /><AudioLines /></div>
        <div ref={scroll} className="scroll-track" onScroll={e => setOffset(e.currentTarget.scrollLeft)}>
          <div className="track" style={{ width: `${zoom * 100}%` }}
            role="slider" aria-label="Source playhead" tabIndex={0} aria-valuemin={0}
            aria-valuemax={clip.frames - 1} aria-valuenow={frame} aria-valuetext={clock(frame)}
            onPointerDown={down} onPointerMove={move} onLostPointerCapture={() => { drag.current = null }}>
            <canvas ref={canvas} aria-hidden="true" style={{width: viewport.width}} />
            {selection && <div className="selection" style={{ left: `${100 * selection.start / clip.frames}%`,
              width: `${100 * lengthOf(selection) / clip.frames}%` }} />}
            <div className="playhead" style={{ left: `${100 * frame / clip.frames}%` }} />
          </div>
        </div>
      </div>
      <footer>
        <div className="legend"><span>Cut</span><span>Kept</span><span>Protected</span></div>
          <span className="tip">{simple ? clip.montage ? 'Mint bars show B-roll. The main recording supplies the audio.' : 'Marked cuts skip during edited playback.' : selection
          ? `Selected ${clock(selection.start)} to ${clock(selection.end)}`
          : 'Drag to select a moment. Scrub along the ruler.'}</span>
        <span className="source-clock">Source {clock(frame)} / {clock(clip.frames)}</span>
      </footer>
    </section>
  )
}
