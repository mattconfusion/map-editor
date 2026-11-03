import type { HillObject, Pt } from '../model/types'
import { HILL_DEFAULTS } from '../model/hills'
import { wobbleOf } from '../model/wobble'
import { mulberry32 } from '../util/prng'
import { flatten, pathD, ribbon } from './geometry'
import { PointGrid } from './grid'
import { grey } from './tone'
import { makeNoise } from './noise'

const n2 = (v: number) => Math.round(v * 100) / 100
const n1 = (v: number) => Math.round(v * 10) / 10
const rad = (deg: number) => (deg * Math.PI) / 180

interface Frame {
  p: Pt
  /** unit tangent along the drawing direction */
  t: Pt
  /** unit normal pointing downhill */
  n: Pt
}

/** Positions along the crest by distance, with tangent and downhill normal. */
function crestFrames(o: HillObject, step: number) {
  const samples = flatten(o.points, o.smooth, step, o.closed)
  const m = samples.length
  const cum = [0]
  for (let i = 1; i < m; i++) cum.push(cum[i - 1] + Math.hypot(samples[i].p.x - samples[i - 1].p.x, samples[i].p.y - samples[i - 1].p.y))
  const total = cum[m - 1]
  const sign = o.downhill === 'left' ? 1 : -1

  const frameAt = (s: number): Frame => {
    let lo = 0
    let hi = m - 1
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1
      if (cum[mid] <= s) lo = mid
      else hi = mid
    }
    const span = cum[hi] - cum[lo] || 1
    const f = Math.min(1, Math.max(0, (s - cum[lo]) / span))
    const a = samples[lo].p
    const b = samples[hi].p
    const l = Math.hypot(b.x - a.x, b.y - a.y) || 1
    const t = { x: (b.x - a.x) / l, y: (b.y - a.y) / l }
    // (ty, -tx) is the visual left of the direction of travel on a y-down screen
    return { p: { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f }, t, n: { x: sign * t.y, y: sign * -t.x } }
  }
  return { samples, cum, total, frameAt }
}

/** A hand-drawn stroke: a cubic that can bow one way then the other. */
export interface Stroke {
  a: Pt
  b: Pt
  /** sideways offsets of the two inner control points, in px */
  b1: number
  b2: number
}

export function strokeCurve(s: Stroke) {
  const dx = s.b.x - s.a.x
  const dy = s.b.y - s.a.y
  const len = Math.hypot(dx, dy) || 1
  const px = -dy / len
  const py = dx / len
  const c1 = { x: s.a.x + dx / 3 + px * s.b1, y: s.a.y + dy / 3 + py * s.b1 }
  const c2 = { x: s.a.x + (2 * dx) / 3 + px * s.b2, y: s.a.y + (2 * dy) / 3 + py * s.b2 }
  const at = (t: number): Pt => {
    const m = 1 - t
    return {
      x: m * m * m * s.a.x + 3 * m * m * t * c1.x + 3 * m * t * t * c2.x + t * t * t * s.b.x,
      y: m * m * m * s.a.y + 3 * m * m * t * c1.y + 3 * m * t * t * c2.y + t * t * t * s.b.y,
    }
  }
  const tangent = (t: number): Pt => {
    const m = 1 - t
    const x = 3 * m * m * (c1.x - s.a.x) + 6 * m * t * (c2.x - c1.x) + 3 * t * t * (s.b.x - c2.x)
    const y = 3 * m * m * (c1.y - s.a.y) + 6 * m * t * (c2.y - c1.y) + 3 * t * t * (s.b.y - c2.y)
    const l = Math.hypot(x, y) || 1
    return { x: x / l, y: y / l }
  }
  return { at, tangent, len }
}

/**
 * One ink stroke as a filled wedge. The pen touches down thin, swells quickly, then tapers to a point.
 * [t0, t1] selects a part of the stroke so it can be drawn broken.
 */
export function wedge(s: Stroke, w0: number, t0 = 0, t1 = 1): string {
  const { at, tangent, len } = strokeCurve(s)
  const steps = Math.max(4, Math.min(10, Math.round((len * (t1 - t0)) / (w0 * 4))))
  const left: Pt[] = []
  const right: Pt[] = []
  for (let i = 0; i <= steps; i++) {
    const t = t0 + ((t1 - t0) * i) / steps
    const p = at(t)
    const d = tangent(t)
    const touch = 0.5 + 0.5 * Math.min(1, t / 0.12)
    const w = (w0 * touch * Math.max(0, 1 - t) ** 0.85) / 2
    left.push({ x: p.x - d.y * w, y: p.y + d.x * w })
    right.push({ x: p.x + d.y * w, y: p.y - d.x * w })
  }
  const pts = [...left, ...right.reverse()]
  return pts.map((p, i) => `${i ? 'L' : 'M'}${n1(p.x)} ${n1(p.y)}`).join('') + 'Z'
}

function generate(o: HillObject, u: number): string {
  const P = { ...HILL_DEFAULTS, ...o.params }
  // wobble stretches or flattens everything loose about the hand: how much strokes bow, drift, tilt and start off the line
  const wob = wobbleOf(o)
  P.angleJitter *= wob
  P.drift *= wob
  P.curve *= wob
  const rng = mulberry32(o.seed)
  const loop = o.closed
  const { samples, cum, total, frameAt } = crestFrames(o, Math.max(u, 1.5))
  if (total < u) return ''
  const noise = makeNoise(rng, 9, loop)
  const driftNoise = makeNoise(rng, 6, loop)
  // finer-grained length noise gives runs of longer and shorter strokes instead of a regular comb
  const fineNoise = makeNoise(rng, Math.min(80, Math.max(6, Math.round(total / (10 * u)))), loop)

  // strokes start clear of the edge line
  const clear = (P.edge === 'double' ? P.edgeGap / 2 : P.edge === 'single' ? P.edgeWeight / 2 : 0) + 0.3
  const w0 = P.weight * 1.4 * u
  const wedges: string[] = []

  // --- collision avoidance -------------------------------------------------------------------
  // A stroke stops short of any stroke already drawn and of distant parts of the crest line
  // (where the path doubles back or closes on itself), as a pen lifted before it hits the ink.
  const strokeGap = Math.max(0.9 * u, 0.5 * P.spacing * u)
  const crestGap = (2 + (P.edge === 'double' ? P.edgeGap / 2 : 0)) * u
  const strokeGrid = new PointGrid<Pt>(strokeGap)
  const crestGrid = new PointGrid<Pt & { s: number }>(crestGap)
  samples.forEach((sm, i) => crestGrid.add({ ...sm.p, s: cum[i] }))
  const window = 3 * u
  const nearCrestElsewhere = (x: number, y: number, s: number) =>
    crestGrid.find(x, y, crestGap, (q) => {
      const d = Math.abs(q.s - s)
      return (loop ? Math.min(d, total - d) : d) > window
    }) !== null

  /** Trim `st` so it clears everything drawn so far; returns null if too little is left. */
  const place = (st: Stroke, s: number): Stroke | null => {
    const { at, len } = strokeCurve(st)
    const dt = (0.7 * strokeGap) / len
    let tEnd = 1
    for (let t = 0; t <= 1; t += dt) {
      const p = at(t)
      if (strokeGrid.find(p.x, p.y, strokeGap) || nearCrestElsewhere(p.x, p.y, s)) {
        tEnd = t - (1.1 * u) / len
        break
      }
    }
    if (tEnd * len < 2.5 * u) return null
    const trimmed = tEnd >= 1 ? st : { a: st.a, b: at(tEnd), b1: st.b1 * tEnd, b2: st.b2 * tEnd }
    const c = strokeCurve(trimmed)
    for (let t = 0; t <= 1; t += (0.7 * strokeGap) / c.len) strokeGrid.add(c.at(t))
    return trimmed
  }

  for (let row = 0; row < P.rows; row++) {
    const f = P.rowFalloff ** row
    const space = P.spacing * (1 + 0.25 * row)
    const rowOff = (clear + row * P.rowOffset) * u
    for (let s = rng() * space * 0.5 * u; s < total; s += space * u * (0.55 + 0.9 * rng())) {
      // draw every random number up front so skipping a stroke never shifts the sequence
      const skip = rng() < P.gaps
      const lenJitter = 0.8 + 0.35 * rng()
      const short = rng() < 0.07 ? 0.5 : 1
      const jitter = (rng() - 0.5) * 2 * P.angleJitter
      const startJit = rng() ** 2 * 2.4 * u * wob
      const r1 = rng() - 0.5
      const r2 = rng() - 0.5
      const pressure = 0.75 + 0.5 * rng()
      const broken = rng() < P.breaks
      const breakAt = 0.5 + 0.15 * rng()
      if (skip) continue

      const frac = s / total
      const bell = loop ? 1 : Math.sin(Math.PI * frac) ** 0.7
      const profile = 1 - P.taper * (1 - bell)
      const len = (P.minLen + (P.maxLen - P.minLen) * profile * (0.15 + 0.5 * noise(frac) + 0.35 * fineNoise(frac))) * u * f * lenJitter * short
      if (len < 1.2 * u) continue

      const dn = driftNoise(frac) - 0.5
      const ang = rad(dn * 2 * P.drift + jitter)
      const { p, n } = frameAt(s)
      const dir = { x: n.x * Math.cos(ang) - n.y * Math.sin(ang), y: n.x * Math.sin(ang) + n.y * Math.cos(ang) }
      const a = { x: p.x + n.x * (rowOff + startJit), y: p.y + n.y * (rowOff + startJit) }
      const reach = len * 0.16 * P.curve
      const placed = place(
        { a, b: { x: a.x + dir.x * len, y: a.y + dir.y * len }, b1: reach * (r1 + dn * 0.6), b2: reach * (r2 + dn * 0.6) },
        s,
      )
      if (!placed) continue
      const lenPx = strokeCurve(placed).len
      if (broken && lenPx > 9 * u) {
        wedges.push(wedge(placed, w0 * pressure, 0, breakAt), wedge(placed, w0 * pressure, Math.min(0.95, breakAt + 0.1), 1))
      } else wedges.push(wedge(placed, w0 * pressure))
    }
  }

  // fan the strokes around the open ends so the hill closes with a rounded cap
  if (P.roundEnds && !loop) {
    for (const atEnd of [false, true]) {
      const { p, t, n } = frameAt(atEnd ? total : 0)
      const out = atEnd ? t : { x: -t.x, y: -t.y }
      const radius = P.maxLen * 0.55 * u
      const count = Math.min(14, Math.max(4, Math.round(((Math.PI / 2) * radius) / (P.spacing * u * 1.1))))
      for (let k = 1; k <= count; k++) {
        const th = (k / (count + 1)) * (Math.PI / 2) + (rng() - 0.5) * 0.08
        // strokes shorten the further they swing round the tip
        const len = (P.maxLen * 0.8 * (1 - 0.65 * (k / count) ** 1.5) + P.minLen * 0.3) * u * (0.85 + 0.3 * rng())
        const dir = { x: n.x * Math.cos(th) + out.x * Math.sin(th), y: n.y * Math.cos(th) + out.y * Math.sin(th) }
        const a = { x: p.x + n.x * clear * u, y: p.y + n.y * clear * u }
        const reach = len * 0.1 * P.curve
        const b1 = reach * (rng() - 0.5)
        const b2 = reach * (rng() - 0.5)
        const pressure = 0.75 + 0.5 * rng()
        const placed = place({ a, b: { x: a.x + dir.x * len, y: a.y + dir.y * len }, b1, b2 }, atEnd ? total : 0)
        if (placed) wedges.push(wedge(placed, w0 * pressure))
      }
    }
  }

  let ink = `<g fill="#000" stroke="none"><path d="${wedges.join('')}"/></g>`
  let lines = ''

  // edge lines wobble a little and the outer line of a double edge has uneven dashes
  const wobbleKnots = Math.min(60, Math.max(4, Math.round(total / (25 * u))))
  const wobble = () => {
    const w = makeNoise(rng, wobbleKnots, loop)
    return (i: number, count: number) => (w(i / Math.max(1, count - 1)) - 0.5) * 0.9 * u * wob
  }
  const dashes = (len: number) => {
    if (len <= 0) return ''
    const parts = Array.from({ length: 8 }, (_, i) => n2(len * u * (i % 2 ? 0.25 + 0.3 * rng() : 0.7 + 0.6 * rng())))
    return ` stroke-dasharray="${parts.join(' ')}"`
  }
  const polyline = (pts: Pt[], w: number, dash: number) =>
    `<path d="${pts.map((p, i) => `${i ? 'L' : 'M'}${n2(p.x)} ${n2(p.y)}`).join('')}" stroke-width="${n2(w * u)}" stroke-linejoin="round"${dashes(dash)}/>`
  const wobbled = (bank: { p: Pt; n: Pt }[]) => {
    const wob = wobble()
    return bank.map((b, i) => ({ x: b.p.x + b.n.x * wob(i, bank.length), y: b.p.y + b.n.y * wob(i, bank.length) }))
  }

  if (P.edge === 'single') {
    lines += polyline(wobbled(ribbon(samples, () => 0, loop).left), P.edgeWeight, 0)
  } else if (P.edge === 'double') {
    const { left, right } = ribbon(samples, () => (P.edgeGap * u) / 2, loop)
    // `ribbon` puts its first bank on the visual right; the downhill side is the outer line
    const [outer, inner] = o.downhill === 'left' ? [right, left] : [left, right]
    lines += polyline(wobbled(inner), P.edgeWeight, 0) + polyline(wobbled(outer), P.edgeWeight, P.edgeDash)
  }

  // stipple band: Poisson-disk dots that thin out with distance, either beyond the hachures or
  // behind the edge line on the flat side of the crest. Dot size varies a little.
  if (o.stipple.enabled) {
    const behind = (o.stipple.side ?? 'foot') === 'behind'
    const density = Math.max(0.1, o.stipple.density)
    const minDist = ((behind ? 1.4 : 1.9) * u) / density
    const widthPx = o.stipple.width * u
    const start = behind
      ? (clear + 0.6) * u
      : (clear + (P.rows - 1) * P.rowOffset + P.maxLen * P.rowFalloff ** (P.rows - 1)) * u + 1.5 * u
    const dir = behind ? -1 : 1
    const dotGrid = new PointGrid<Pt>(minDist)
    const sizes: string[][] = [[], [], []]
    for (let s = 0; s < total; s += minDist * 0.6) {
      for (let tries = 0; tries < 3; tries++) {
        const d = rng()
        const along = s + (rng() - 0.5) * minDist
        const size = Math.min(2, Math.floor(rng() * 3))
        const { p, n } = frameAt(Math.min(total, Math.max(0, along)))
        const dn = (behind ? d * d : d) * widthPx
        if (rng() > (1 - d) ** (behind ? 0.8 : 1.2)) continue
        const x = p.x + n.x * dir * (start + dn)
        const y = p.y + n.y * dir * (start + dn)
        if (dotGrid.find(x, y, minDist)) continue
        dotGrid.add({ x, y })
        sizes[size].push(`M${n2(x)} ${n2(y)}h0`)
      }
    }
    sizes.forEach((dots, i) => {
      if (dots.length) lines += `<path d="${dots.join('')}" stroke-width="${n2((behind ? 0.5 : 0.65) * u * (1 + i * 0.35))}"/>`
    })
  }

  ink += `<g fill="none" stroke="#000" stroke-linecap="round">${lines}</g>`
  return ink
}

const cache = new Map<string, string>()
const CACHE_LIMIT = 300

/** Hachure markup for a hill. Cached on the object's content so unrelated edits do not regenerate it. */
export function hillMarkup(o: HillObject, u: number): string {
  if (o.points.length < 2) return ''
  const key = `${u}|${JSON.stringify(o)}`
  const hit = cache.get(key)
  if (hit !== undefined) return hit
  const markup = generate(o, u)
  cache.set(key, markup)
  if (cache.size > CACHE_LIMIT) cache.delete(cache.keys().next().value!)
  return markup
}

/**
 * The greyscale background of a hill. A closed hill fills the shape it encloses; an open hill fills
 * the slope band from the crest line out to where its hachures reach.
 */
export function hillFill(o: HillObject, u: number): string {
  if (o.tone === undefined || o.points.length < 2) return ''
  const fill = grey(o.tone)
  if (o.closed) return `<path d="${pathD(o.points, o.smooth, undefined, true)}" fill="${fill}" stroke="none"/>`
  const P = { ...HILL_DEFAULTS, ...o.params }
  const clear = (P.edge === 'double' ? P.edgeGap / 2 : P.edge === 'single' ? P.edgeWeight / 2 : 0) + 0.3
  const reach = (clear + (P.rows - 1) * P.rowOffset + P.maxLen * 0.8) * u
  const samples = flatten(o.points, o.smooth, Math.max(u, 1.5), false)
  const { left, right } = ribbon(samples, () => reach)
  // `ribbon` puts its first bank on the visual right; downhill 'left' is the visual left
  const far = (o.downhill === 'left' ? right : left).map((b) => b.p)
  const pts = [...samples.map((s) => s.p), ...far.reverse()]
  return `<path d="${pts.map((p, i) => `${i ? 'L' : 'M'}${n2(p.x)} ${n2(p.y)}`).join('')}Z" fill="${fill}" stroke="none"/>`
}
