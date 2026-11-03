import type { MapObject, Pt } from '../model/types'

const r = (n: number) => Math.round(n * 100) / 100

/** Polyline, or a Catmull-Rom spline converted to cubic Béziers when `smooth`. `ext` adds straight run-offs at either end. */
export function pathD(pts: Pt[], smooth: boolean, ext?: { start?: Pt; end?: Pt }, closed = false): string {
  if (pts.length === 0) return ''
  const head = (ext?.start ? `M${r(ext.start.x)} ${r(ext.start.y)}L` : 'M') + `${r(pts[0].x)} ${r(pts[0].y)}`
  const tail = ext?.end ? `L${r(ext.end.x)} ${r(ext.end.y)}` : ''
  if (pts.length < 3 || !smooth) {
    return head + pts.slice(1).map((p) => `L${r(p.x)} ${r(p.y)}`).join('') + tail + (closed ? 'Z' : '')
  }
  let d = head
  const n = pts.length
  const at = (i: number, fallback: Pt) => (closed ? pts[(i + n) % n] : (pts[i] ?? fallback))
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const p1 = pts[i]
    const p2 = at(i + 1, p1)
    const p0 = at(i - 1, p1)
    const p3 = at(i + 2, p2)
    const c1 = { x: p1.x + (p2.x - p0.x) / 6, y: p1.y + (p2.y - p0.y) / 6 }
    const c2 = { x: p2.x - (p3.x - p1.x) / 6, y: p2.y - (p3.y - p1.y) / 6 }
    d += `C${r(c1.x)} ${r(c1.y)} ${r(c2.x)} ${r(c2.y)} ${r(p2.x)} ${r(p2.y)}`
  }
  return d + tail + (closed ? 'Z' : '')
}

/** A point `len` beyond an end of the line, along its end tangent. Used for caps that run off the map. */
export function extendEnd(pts: Pt[], atStart: boolean, len: number): Pt {
  const a = atStart ? pts[0] : pts[pts.length - 1]
  const b = atStart ? pts[1] : pts[pts.length - 2]
  const dx = a.x - b.x
  const dy = a.y - b.y
  const l = Math.hypot(dx, dy) || 1
  return { x: a.x + (dx / l) * len, y: a.y + (dy / l) * len }
}

export interface Sample {
  p: Pt
  /** index of the segment between nodes `seg` and `seg + 1`, and position t within it */
  seg: number
  t: number
}

/**
 * Flatten the (smoothed) line into samples roughly `step` apart, remembering where each sits between nodes.
 * A closed line ends on its first point again.
 */
export function flatten(pts: Pt[], smooth: boolean, step: number, closed = false): Sample[] {
  const out: Sample[] = []
  const n = pts.length
  const at = (i: number, fallback: Pt) => (closed ? pts[(i + n) % n] : (pts[i] ?? fallback))
  const segs = closed ? n : n - 1
  for (let i = 0; i < segs; i++) {
    const p1 = pts[i]
    const p2 = at(i + 1, p1)
    let c1 = { x: p1.x + (p2.x - p1.x) / 3, y: p1.y + (p2.y - p1.y) / 3 }
    let c2 = { x: p2.x - (p2.x - p1.x) / 3, y: p2.y - (p2.y - p1.y) / 3 }
    if (smooth && n >= 3) {
      const p0 = at(i - 1, p1)
      const p3 = at(i + 2, p2)
      c1 = { x: p1.x + (p2.x - p0.x) / 6, y: p1.y + (p2.y - p0.y) / 6 }
      c2 = { x: p2.x - (p3.x - p1.x) / 6, y: p2.y - (p3.y - p1.y) / 6 }
    }
    const steps = Math.max(2, Math.ceil(Math.hypot(p2.x - p1.x, p2.y - p1.y) / step))
    for (let k = 0; k < steps; k++) {
      const t = k / steps
      const m = 1 - t
      out.push({
        p: {
          x: m * m * m * p1.x + 3 * m * m * t * c1.x + 3 * m * t * t * c2.x + t * t * t * p2.x,
          y: m * m * m * p1.y + 3 * m * m * t * c1.y + 3 * m * t * t * c2.y + t * t * t * p2.y,
        },
        seg: i,
        t,
      })
    }
  }
  out.push({ p: closed ? pts[0] : pts[n - 1], seg: Math.max(0, segs - 1), t: 1 })
  return out
}

export interface BankPoint {
  p: Pt
  /** unit normal pointing away from the centreline */
  n: Pt
}

/** Offset both banks of a ribbon whose half-width at each sample is `half(i)`. */
export function ribbon(samples: Sample[], half: (i: number) => number, closed = false): { left: BankPoint[]; right: BankPoint[] } {
  const left: BankPoint[] = []
  const right: BankPoint[] = []
  for (let i = 0; i < samples.length; i++) {
    const m = samples.length - 1 // a closed loop repeats its first sample at the end
    const a = samples[closed ? (i - 1 + m) % m : Math.max(0, i - 1)].p
    const b = samples[closed ? (i + 1) % m : Math.min(m, i + 1)].p
    const l = Math.hypot(b.x - a.x, b.y - a.y) || 1
    const n = { x: -(b.y - a.y) / l, y: (b.x - a.x) / l }
    const c = samples[i].p
    const h = half(i)
    left.push({ p: { x: c.x + n.x * h, y: c.y + n.y * h }, n })
    right.push({ p: { x: c.x - n.x * h, y: c.y - n.y * h }, n: { x: -n.x, y: -n.y } })
  }
  return { left, right }
}

export function ribbonD(left: Pt[], right: Pt[]): string {
  const all = [...left, ...[...right].reverse()]
  return all.map((p, i) => `${i ? 'L' : 'M'}${r(p.x)} ${r(p.y)}`).join('') + 'Z'
}

/** Closest point on the polyline, used to insert a node into an existing segment. */
export function nearestSegment(pts: Pt[], p: Pt): { index: number; point: Pt; dist: number } | null {
  let best: { index: number; point: Pt; dist: number } | null = null
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i]
    const b = pts[i + 1]
    const dx = b.x - a.x
    const dy = b.y - a.y
    const len2 = dx * dx + dy * dy
    const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2))
    const point = { x: a.x + t * dx, y: a.y + t * dy }
    const dist = Math.hypot(p.x - point.x, p.y - point.y)
    if (!best || dist < best.dist) best = { index: i, point, dist }
  }
  return best
}

/** Whether the object's outline is a closed loop. */
export const isClosed = (o: MapObject) => (o.type === 'Hill' && o.closed) || (o.type === 'Scatter' && o.shape === 'polygon')

/** Path of an object's control line, for selection highlights and hit testing. Stamps have none. */
export function outlineD(o: MapObject): string {
  switch (o.type) {
    case 'Line':
      return pathD(o.points, o.smooth)
    case 'Hill':
      return pathD(o.points, o.smooth, undefined, o.closed)
    case 'Scatter':
      return pathD(o.points, !!o.smooth, undefined, o.shape === 'polygon')
    case 'Label':
      return o.points.length > 1 ? pathD(o.points, o.smooth) : ''
    case 'Arrow':
      return pathD(o.points, o.smooth)
    case 'Stamp':
    case 'Bridge':
    case 'Compass':
    case 'ScaleBar':
      return ''
  }
}
