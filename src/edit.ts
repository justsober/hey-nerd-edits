// Spans are [start, end) on the source clock. Only B-roll uses edited time.
export const FPS = 30
export type Span = { start: number; end: number }
export type AutoOptions = {
  fit_mode?: 'auto' | 'blur_fill' | 'paper_frame' | 'cover_crop' | 'dark_pad'
  speech: boolean; language: 'auto' | 'english' | 'hindi' | 'hinglish'; vision: boolean
  matchesOnly: boolean
  pacing: boolean; color: boolean; framing: boolean; transitions: boolean; captions: boolean
}
type Look = {
  samples: number
  color: {
    brightness: number; contrast: number; saturation: number; warmth: number
    tones?: ([number, number, number] | null)[]
  }
  framing: { face_samples: number; center_x: number; center_y: number; face_height: number }
  transitions: (Span & { kind: 'dissolve' | 'dip_black' | 'dip_white' | 'wipe_right' | 'wipe_left' | 'wipe_down' | 'wipe_up' })[]
  captions: null | {
    samples: number; center_x: number; center_y: number; height: number; color: string
    outline: string | null; background: string | null; highlight?: string | null
    bold: boolean; uppercase: boolean; words_per_caption: number | null
  }
}
export type Recipe = {
  version: number; name: string; width: number; height: number; frames: number
  cuts: number[]; palette: string[]; look?: Look
}
export type ScanMode='quick'|'timing'|'detailed'
export type ScanReport={recipe:Recipe;stages:[string,number][]}
export type Evidence = {frame: number; alternatives?: number[]; scene: number; kind: 'text'|'visual'|'shared'|'filename'|'description'; term: string; score: number}
type Shot = {offset: number; remaining?: number | null; samples: number; evidence: Evidence | null; fit: boolean}
type Asset = {name: string; cue: number | null; detail: Shot; alternates?: Shot[]}
export type Montage = {
  available: {ocr: boolean; faces: boolean; locator: boolean} | null
  assets: Asset[]
  recipe: Recipe | null
  options: AutoOptions | null
  size: [number, number] | null
  captioned: boolean
  speech: 'off' | 'silent' | 'unavailable' | 'scanned'
}
type Insert = Span & { index: number; alt?: number; reason: 'speech' | 'reference' | 'spacing' }
export const chosenShot = (asset: Asset, item?: Insert) =>
  item?.alt == null ? asset.detail : asset.alternates?.[item.alt]
export type Settings = { threshold: number; gap: number; padding: number }
export type Area={x:number;y:number;w:number;h:number}
export type Position=Area & {frame:number}
export type Mask=Span & Area & {solid:boolean;path?:Position[]}
export type Word={frame:number;end:number;text:string}
export type CaptionStyle=NonNullable<Look['captions']>
export type Transcript={language:string;words:Word[];burn:boolean;style:CaptionStyle}
export type Edit = Settings & {
  transcript?:Transcript
  design?:import('./artwork').Design
  masks?:Mask[]
  manual_only?:boolean
  cuts: Span[]; protected: Span[]; kept: Span[]; manual: Span[]
  inserts?: Insert[]; hidden?: number[]
}
export type Row = Span & { kind: 'cut' | 'kept' | 'protected' }
export type Clip = {
  fingerprint: string
  id: string; name: string; proxy: string; strip: string | null; poster: string | null; tiles: number
  width: number; height: number; frames: number; audio: boolean; peaks: number[]
  example: boolean; edit: Edit | null; montage: Montage | null
}

export const defaults: Settings = { threshold: -36, gap: 15, padding: 4 }
export const presets = {
  Gentle: { threshold: -42, gap: 24, padding: 7 },
  Balanced: defaults,
  Tight: { threshold: -32, gap: 10, padding: 2 },
}
export const lengthOf = (s: Span) => s.end - s.start
export const overlaps = (a: Span, b: Span) => a.start < b.end && b.start < a.end
export const duration = (spans: Span[]) => spans.reduce((n, s) => n + lengthOf(s), 0)
export const seconds = (frames: number) => `${(frames / FPS).toFixed(2)} s`
export const clamp = (n: number, max: number) => Math.max(0, Math.min(n, max))
const two = (n: number) => n.toString().padStart(2, '0')
export function clock(frames: number, precise = true) {
  const total = Math.floor(frames / FPS)
  const fraction = precise ? `.${two(Math.round(frames % FPS * 100 / FPS))}` : ''
  return `${two(Math.floor(total / 60))}:${two(total % 60)}${fraction}`
}

export function pauses(peaks: number[], settings: Settings): Span[] {
  const limit = 10 ** (settings.threshold / 20)
  const found: Span[] = []
  let start = 0
  for (let i = 0; i <= peaks.length; i++) {
    if (i < peaks.length && peaks[i] < limit) continue
    // An entirely quiet recording needs a human decision.
    if (start === 0 && i === peaks.length) break
    if (i - start >= settings.gap) {
      const a = start === 0 ? 0 : start + settings.padding
      const b = i === peaks.length ? i : i - settings.padding
      if (b > a) found.push({ start: a, end: b })
    }
    start = i + 1
  }
  return found
}

function merge(...sets: Span[][]) {
  const result: Span[] = []
  for (const { start, end } of sets.flat().sort((a, b) => a.start - b.start)) {
    const prev = result.at(-1)
    if (prev && prev.end >= start) prev.end = Math.max(end, prev.end)
    else result.push({ start, end })
  }
  return result
}

// Both lists are ordered and internally disjoint. A lock can split a proposed cut in two.
function subtract(spans: Span[], exclusions: Span[]) {
  const result: Span[] = []
  let j = 0
  for (const span of spans) {
    let cursor = span.start
    while (j < exclusions.length && exclusions[j].end <= cursor) j++
    for (let k = j; k < exclusions.length && exclusions[k].start < span.end; k++) {
      const skip = exclusions[k]
      if (skip.start > cursor) result.push({ start: cursor, end: skip.start })
      cursor = skip.end
    }
    if (cursor < span.end) result.push({ start: cursor, end: span.end })
  }
  return result
}

export function plan(peaks: number[], edit: Omit<Edit, 'cuts'>): Edit {
  const cuts = subtract(merge(edit.manual_only?[]:pauses(peaks, edit), edit.manual), merge(edit.kept, edit.protected))
  return { ...edit, cuts }
}
export function initial(peaks: number[], settings: Settings = defaults) {
  return plan(peaks, { ...settings, protected: [], kept: [], manual: [] })
}
export function rows(edit: Edit): Row[] {
  const mark = (kind: Row['kind'], spans: Span[]) =>
    spans.map(({ start, end }) => ({ kind, start, end }))
  return [
    ...mark('cut', edit.cuts),
    ...mark('kept', subtract(edit.kept, edit.protected)),
    ...mark('protected', edit.protected),
  ].sort((a, b) => a.start - b.start)
}

export type Action = 'cut' | 'manual' | 'keep' | 'protect' | 'unprotect'
export function decide(peaks: number[], edit: Edit, action: Action, span: Span) {
  const area = [{ start: span.start, end: span.end }]
  switch (action) {
    case 'keep':
      return plan(peaks, { ...edit, kept: merge(edit.kept, area) })
    case 'manual':
      return plan(peaks, {
        ...edit, kept: subtract(edit.kept, area), manual: merge(edit.manual, subtract(area, edit.protected)),
      })
    case 'cut':
      return plan(peaks, {
        ...edit, kept: subtract(edit.kept, area),
        manual: merge(edit.manual, subtract(area, merge(edit.manual_only?[]:pauses(peaks, edit), edit.protected))),
      })
    case 'protect':
      return plan(peaks, { ...edit, protected: merge(edit.protected, area) })
    case 'unprotect':
      return plan(peaks, { ...edit, protected: subtract(edit.protected, area) })
  }
}

export function keepAll(peaks: number[], edit: Edit) {
  return plan(peaks, { ...edit, kept: merge(edit.kept, edit.cuts) })
}

export function toEdited(source: number, cuts: Span[]) {
  let removed = 0
  for (const cut of cuts) {
    if (source <= cut.start) break
    removed += Math.min(source, cut.end) - cut.start
  }
  return source - removed
}
export function toSource(edited: number, cuts: Span[]) {
  let source = edited
  for (const cut of cuts) {
    if (source < cut.start) break
    source += lengthOf(cut)
  }
  return source
}

export function hasRender(edit: Edit, montage?: Montage | null) {
  // A styled A-roll still needs a render if every insert is hidden.
  return !!edit.transcript?.burn || !!edit.design || !!edit.masks?.length || edit.cuts.length > 0 || !!edit.inserts?.length || !!montage?.captioned ||
    !!(montage?.recipe?.look && (montage.options?.framing || montage.options?.color))
}

export function shotBoundaries(recipe: Recipe) {
  const transitions = recipe.look?.transitions ?? []
  const midpoints = transitions.map(t => Math.floor((t.start + t.end) / 2))
  return [...new Set([...recipe.cuts, ...midpoints])].sort((a,b) => a-b)
}

const minimum = 15
const gap = 10

// Pick one scene per file across the whole edit. A greedy choice for the
// first strong match could take the only usable slot of a different photo.
function speechInserts(assets: Asset[], active: number[], unlocked: Span[], cuts: Span[]): Insert[] {
  type Candidate = { insert: Insert; score: number; bit: number }
  const choices: Candidate[] = []
  for (const [slot, index] of active.entries()) {
    const asset = assets[index]
    const shots = [asset.detail, ...asset.alternates ?? []]
    for (const [j, shot] of shots.entries()) {
      const evidence = shot?.evidence
      const cue = j === 0 ? asset.cue : evidence?.frame
      if (cue == null) continue
      for (const source of [cue, ...evidence?.alternatives ?? []]) {
        if (cuts.some(c => c.start <= source && source < c.end)) continue
        const at = toEdited(source, cuts)
        const room = unlocked.find(s => s.start <= at && at < s.end)
        if (!room) continue
        const start = Math.min(at, room.end - minimum)
        const insert: Insert = {index, start, end: start + minimum, reason: 'speech'}
        if (j) insert.alt = j - 1
        // Resolve equal evidence in favor of the original scene and mention.
        // Tie-breaks over all 12 assets are worth less than one score unit.
        const firstMention = source === cue ? (evidence?.kind === 'shared' ? 1 : 2) : 0
        const score = (evidence?.score ?? 1) * 256 + 12 - j * 2 + firstMention
        choices.push({insert, score, bit: 1 << slot})
      }
    }
  }
  if (!choices.length) return []
  choices.sort((a,b) => a.insert.start - b.insert.start)
  // Row i is the best score using the first i slots and the assets present
  // in the mask. All reservations have equal length, so the last compatible
  // row moves only forward. The native picker limits the mask to 12 bits.
  const states = 1 << active.length
  const scores = [new Int32Array(states)]
  const compatible: number[] = []
  let before = 0
  for (const [i, {insert, score, bit}] of choices.entries()) {
    while (before < i && choices[before].insert.end + gap <= insert.start) before++
    compatible.push(before)
    const row = scores[i].slice()
    const prior = scores[before]
    for (let mask = bit; mask < states; mask++) {
      if (mask & bit) row[mask] = Math.max(row[mask], score + prior[mask ^ bit])
    }
    scores.push(row)
  }
  const selected: Insert[] = []
  let mask = states - 1
  for (let row = choices.length; row > 0;) {
    const previous = row - 1
    if (scores[row][mask] === scores[previous][mask]) {
      row = previous
    } else {
      selected.push(choices[previous].insert)
      mask ^= choices[previous].bit
      row = compatible[previous]
    }
  }
  return selected.reverse()
}

// Keep a gap between visuals. Only matched words can override the normal
// head/tail margins. Cuts and protected intervals always take priority.
export function arrange(clip: Pick<Clip, 'frames' | 'montage'>, edit: Edit): Edit {
  const { montage } = clip
  if (!montage) return edit
  const total = clip.frames - duration(edit.cuts)
  const active = montage.assets.map((_, i) => i).filter(i => !edit.hidden?.includes(i))
  if (!active.length) return {...edit, inserts: []}
  const hold = Math.min(3 * FPS, Math.max(minimum, Math.floor(total * 0.45 / active.length)))
  const head = Math.min(FPS, Math.floor(total * .16))
  const tail = total - Math.min(FPS, Math.floor(total * .13))
  let removed = 0
  let cut = 0
  const locks = edit.protected.map(({start, end}) => {
    while (cut < edit.cuts.length && edit.cuts[cut].end <= start) removed += lengthOf(edit.cuts[cut++])
    return {start: start - removed, end: end - removed}
  })
  const unlocked = subtract([{start: 0, end: total}], locks).filter(s => lengthOf(s) >= minimum)
  const inserts = speechInserts(montage.assets, active, unlocked, edit.cuts)
  // Don't continue beyond a recognized shot into unrelated footage. A very
  // brief shot holds its final frame to meet the minimum reading time.
  const maxLength = (index: number, item?: Insert) => Math.max(minimum, Math.min(3 * FPS,
    chosenShot(montage.assets[index], item)?.remaining ?? 3 * FPS))
  function place(index: number, start: number, length: number, reason: Insert['reason']) {
    const end = start + Math.min(length, maxLength(index))
    inserts.push({ index, start, end, reason })
    free = subtract(free, [{start: start - gap, end: end + gap}]).filter(s => lengthOf(s) >= minimum)
  }

  // Repeat the reference shot pattern on the edited clock, skipping cuts
  // too close together for a readable visual. Do not stretch the speech.
  const rhythm: Span[] = []
  const ref = montage.options?.pacing === false ? null : montage.recipe
  const boundaries = ref ? shotBoundaries(ref) : []
  for (const [i, insert] of inserts.entries()) {
    const room = unlocked.find(s => s.start <= insert.start && s.end > insert.start)!
    const next = inserts[i + 1]
    let limit = Math.min(room.end, next ? next.start - gap : total, insert.start + maxLength(insert.index, insert))
    if (insert.start < tail && insert.end <= tail) limit = Math.min(limit, tail)
    // Keep the exact speech onset, then return to the speaker on the
    // next usable reference beat when one falls inside this slot.
    let end = insert.start + hold
    if (ref && boundaries.length && ref.frames > 0) {
      const base = Math.floor(insert.start / ref.frames) * ref.frames
      const beat = base + (boundaries.find(frame => base + frame >= insert.end) ?? ref.frames)
      if (beat >= insert.end && beat <= limit) end = beat
    }
    insert.end = Math.min(end, limit)
  }
  if (montage.options?.matchesOnly) return {...edit, inserts}
  let free = subtract([{start: head, end: tail}], merge(locks, inserts.map(p =>
    ({start: p.start - gap, end: p.end + gap})))).filter(s => lengthOf(s) >= minimum)
  if (ref && boundaries.length && ref.frames > 0) {
    for (let base = 0; base < tail; base += ref.frames) {
      for (let i = 0; i < boundaries.length; i++) {
        const start = base + boundaries[i]
        if (start >= tail) break
        const end = base + (boundaries[i + 1] ?? ref.frames)
        if (end - start >= minimum) rhythm.push({start, end})
      }
    }
  }
  // A short, clear timeline can be packed exactly. Reserve the later slots
  // before centering the first one so a few spare frames never cost a visual.
  if (!rhythm.length && !locks.length && !inserts.length) {
    const space = tail - head
    const count = Math.min(active.length, Math.floor((space + gap) / (minimum + gap)))
    if (count > 0) {
      const length = Math.min(hold, Math.floor((space - gap * (count - 1)) / count))
      const slack = space - length * count - gap * (count - 1)
      for (let i = 0; i < count; i++) {
        const start = head + i * (length + gap) + Math.round(slack * (i + 1) / (count + 1))
        place(active[i], start, length, 'spacing')
      }
    }
    return {...edit, inserts}
  }
  for (const [order, index] of active.entries()) {
    if (!free.length || inserts.some(p => p.index === index)) continue
    const target = Math.round(total * (order + 1) / (active.length + 1) - hold / 2)
    let best: Span | undefined
    let cursor = 0
    for (const shot of rhythm) {
      while (cursor < free.length && free[cursor].end < shot.start + minimum) cursor++
      if (!free[cursor]) break
      if (free[cursor].start > shot.start) continue
      if (!best || Math.abs(shot.start - target) < Math.abs(best.start - target)) {
        best = {start: shot.start, end: Math.min(shot.end, free[cursor].end, shot.start + 3 * FPS)}
      }
    }
    if (best) {
      place(index, best.start, lengthOf(best), 'reference')
      continue
    }
    const choices = free.map(s => {
      const length = Math.min(hold, lengthOf(s))
      const start = Math.max(s.start, Math.min(target, s.end - length))
      return {start, length, cost: Math.abs(start - target) + hold - length}
    })
    const nearest = choices.reduce((a,b) => a.cost <= b.cost ? a : b)
    place(index, nearest.start, nearest.length, 'spacing')
  }
  return {...edit, inserts: inserts.sort((a, b) => a.start - b.start)}
}

export type History = { past: Edit[]; current: Edit; future: Edit[] }
export function advance(state: History, change: Edit | 'undo' | 'redo'): History {
  const { past, current, future } = state
  if (change === 'undo') return past.length
    ? { past: past.slice(0, -1), current: past.at(-1)!, future: [current, ...future] } : state
  if (change === 'redo') return future.length
    ? { past: [...past, current], current: future[0], future: future.slice(1) } : state
  if (JSON.stringify(change) === JSON.stringify(current)) return state
  return { past: [...past.slice(-79), current], current: change, future: [] }
}
