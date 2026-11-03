import type { LineObject, Pt } from '../model/types'
import { flatten } from './geometry'
import { resolveLine } from './linestyle'

/** A road, path or river reduced to what other objects need to know about it: where it runs and how wide it is. */
export interface LineGeo {
  id: string
  preset: LineObject['preset']
  pts: Pt[]
  /** half the width including the casing, in px (the widest point for a river) */
  half: number
  bbox: { x0: number; y0: number; x1: number; y1: number }
}

/** Half the outer width of a line at a node whose width multiplier is `w`, in px. */
export function outerHalf(o: LineObject, u: number, w = 1): number {
  const r = resolveLine(o)
  const k = o.widthScale
  if (r.kind === 'single') return (r.lw * u * k) / 2 + 0.5 * u
  return (r.gap * u * k * w) / 2 + r.lw * u
}

export function lineGeometry(o: LineObject, u: number): LineGeo {
  const pts = flatten(o.points, o.smooth, Math.max(1.5 * u, 2)).map((s) => s.p)
  const widest = Math.max(1, ...(o.widths ?? [1]))
  const half = outerHalf(o, u, o.preset === 'river' ? widest * 1.08 : 1)
  const xs = pts.map((p) => p.x)
  const ys = pts.map((p) => p.y)
  return { id: o.id, preset: o.preset, pts, half, bbox: { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) } }
}

/** Whether (x, y) is within `reach` px of the line's edge, i.e. on it or too close to it. */
export function nearLine(g: LineGeo, x: number, y: number, reach: number): boolean {
  const r = g.half + reach
  const b = g.bbox
  if (x < b.x0 - r || x > b.x1 + r || y < b.y0 - r || y > b.y1 + r) return false
  const r2 = r * r
  for (let i = 0; i < g.pts.length - 1; i++) {
    const a = g.pts[i]
    const c = g.pts[i + 1]
    const dx = c.x - a.x
    const dy = c.y - a.y
    const l2 = dx * dx + dy * dy
    const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / l2))
    const ex = x - (a.x + t * dx)
    const ey = y - (a.y + t * dy)
    if (ex * ex + ey * ey < r2) return true
  }
  return false
}
