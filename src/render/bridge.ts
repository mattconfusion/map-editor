import type { BridgeObject, Pt } from '../model/types'
import { brushStroke } from '../assets/sprites'
import { mulberry32 } from '../util/prng'
import { wobbleOf } from '../model/wobble'
import { grey } from './tone'

const n2 = (v: number) => Math.round(v * 100) / 100
const polyD = (pts: Pt[]) => pts.map((p, i) => `${i ? 'L' : 'M'}${n2(p.x)} ${n2(p.y)}`).join('') + 'Z'

/**
 * A bridge in plan view. A white deck first hides the river's bank lines under it, then the deck is
 * drawn in ink: heavy parapet edges for stone, edges with planks and posts for wood, a light plank
 * walkway for a footbridge. The deck runs a little past each bank. All lines are hand-wobbled and
 * seeded, so the bridge always draws the same.
 */
export function bridgeMarkup(o: BridgeObject, u: number): string {
  const c = o.points[0]
  if (!c) return ''
  const rng = mulberry32(o.seed)
  // wobble scales how far the brush lines stray from true
  const wob = wobbleOf(o)
  const jit = (a: number) => (rng() - 0.5) * 2 * a * wob
  const a = (o.angle * Math.PI) / 180
  const t = { x: Math.cos(a), y: Math.sin(a) }
  const nrm = { x: -Math.sin(a), y: Math.cos(a) }
  const halfL = (o.length * u) / 2
  const halfW = (o.width * u) / 2
  /** a point `s` along the road and `w` across it */
  const P = (s: number, w: number): Pt => ({ x: c.x + t.x * s + nrm.x * w, y: c.y + t.y * s + nrm.y * w })

  const edgeW = (o.variant === 'stone' ? 2.2 : o.variant === 'wooden' ? 1.5 : 1.1) * u
  /** a hand-wobbled brush stroke from (s0, w0) to (s1, w1) */
  const stroke = (s0: number, w0: number, s1: number, w1: number, width: number) => {
    const steps = Math.max(2, Math.round(Math.hypot(s1 - s0, w1 - w0) / (2.4 * u)))
    const pts = Array.from({ length: steps + 1 }, (_, i) => {
      const k = i / steps
      const wob = i > 0 && i < steps ? jit(0.25 * u) : jit(0.12 * u)
      return P(s0 + (s1 - s0) * k, w0 + (w1 - w0) * k + wob)
    })
    return brushStroke(pts, false, rng, width)
  }

  const deck = `<path d="${polyD([P(-halfL, -halfW), P(halfL, -halfW), P(halfL, halfW), P(-halfL, halfW)])}" fill="${o.tone === undefined ? '#fff' : grey(o.tone)}" stroke="none"/>`
  let ink = ''
  // the two edges of the deck, continuing the road's own edges across the water
  for (const side of [-1, 1]) ink += stroke(-halfL, side * (halfW - edgeW / 2), halfL, side * (halfW - edgeW / 2), edgeW)
  // wing walls: each end flares outwards, which is what makes a bridge read at a glance on a map
  const flare = 2.8 * u
  for (const end of [-1, 1])
    for (const side of [-1, 1])
      ink += stroke(end * halfL, side * (halfW - edgeW / 2), end * (halfL + flare), side * (halfW + flare * 0.9), edgeW * 0.85)

  const planks = (gap: number, width: number) => {
    for (let s = -halfL + gap; s < halfL - gap * 0.5; s += gap * (0.85 + 0.3 * rng())) ink += stroke(s, -halfW + edgeW, s, halfW - edgeW, width)
  }
  let blocks = ''
  if (o.variant === 'stone') {
    // heavy abutments at both ends, with a block at each corner like the piers of a stone bridge
    for (const end of [-1, 1]) {
      ink += stroke(end * (halfL - 1.6 * u), -halfW, end * (halfL - 1.6 * u), halfW, 0.8 * u)
      for (const side of [-1, 1]) {
        const s = 1.8 * u
        const ex = end * halfL
        const wy = side * halfW
        blocks += polyD([P(ex - s, wy - s), P(ex + s, wy - s), P(ex + s, wy + s), P(ex - s, wy + s)])
      }
    }
  } else if (o.variant === 'wooden') {
    planks(1.7 * u, 0.55 * u)
    // posts along both rails
    const r = 0.85 * u
    for (const side of [-1, 1])
      for (let s = -halfL + 1.2 * u; s < halfL; s += 3.2 * u) {
        const p = P(s, side * (halfW + 0.2 * u))
        blocks += `M${n2(p.x)} ${n2(p.y)}m${n2(-r)} 0a${n2(r)} ${n2(r)} 0 1 0 ${n2(2 * r)} 0a${n2(r)} ${n2(r)} 0 1 0 ${n2(-2 * r)} 0Z`
      }
  } else {
    planks(2.4 * u, 0.5 * u)
  }
  return `${deck}<g fill="#000" stroke="none"><path d="${ink}"/><path d="${blocks}"/></g>`
}
