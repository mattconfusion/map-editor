import type { Pt } from '../model/types'
import { mulberry32 } from '../util/prng'

/** Smooth 1-D value noise in [0, 1] over x in [0, 1]. With `loop` the ends match so closed shapes have no seam. */
export function makeNoise(rng: () => number, knotCount: number, loop = false) {
  const knots = Array.from({ length: Math.max(2, knotCount) }, () => rng())
  if (loop) knots[knots.length - 1] = knots[0]
  return (x: number) => {
    const f = Math.min(1, Math.max(0, x)) * (knots.length - 1)
    const i = Math.min(knots.length - 2, Math.floor(f))
    const t = (1 - Math.cos((f - i) * Math.PI)) / 2
    return knots[i] * (1 - t) + knots[i + 1] * t
  }
}

export function cumLen(pts: Pt[]): number[] {
  const cum = [0]
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y))
  return cum
}

/** Point at arc distance `d` along a polyline. */
export function pointAt(pts: Pt[], cum: number[], d: number): Pt {
  let lo = 0
  let hi = pts.length - 1
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1
    if (cum[mid] <= d) lo = mid
    else hi = mid
  }
  const span = cum[hi] - cum[lo] || 1
  const f = Math.min(1, Math.max(0, (d - cum[lo]) / span))
  return { x: pts[lo].x + (pts[hi].x - pts[lo].x) * f, y: pts[lo].y + (pts[hi].y - pts[lo].y) * f }
}

/** The part of a polyline between arc distances a and b, including the interpolated ends. */
export function slice(pts: Pt[], cum: number[], a: number, b: number): Pt[] {
  const out = [pointAt(pts, cum, a)]
  for (let i = 0; i < pts.length; i++) if (cum[i] > a && cum[i] < b) out.push(pts[i])
  out.push(pointAt(pts, cum, b))
  return out
}

/**
 * Walk a path of length `total`, alternating "on" and "off" lengths from `next(i)` (even i = on).
 * Returns the [start, end] arc intervals that are on.
 */
export function onIntervals(total: number, next: (i: number) => number, phase = 0): [number, number][] {
  const out: [number, number][] = []
  let d = -phase
  for (let i = 0; d < total; i++) {
    const len = Math.max(0.01, next(i))
    if (i % 2 === 0 && d + len > 0) out.push([Math.max(0, d), Math.min(total, d + len)])
    d += len
  }
  return out
}

/** Smooth 2-D value noise in [0, 1]. `scale` is the distance between lattice points. */
export function makeNoise2(seed: number, scale: number) {
  const hash = (ix: number, iy: number) => {
    let h = Math.imul(ix, 374761393) ^ Math.imul(iy, 668265263) ^ Math.imul(seed | 0, 2246822519)
    h = Math.imul(h ^ (h >>> 13), 1274126177)
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296
  }
  const ease = (t: number) => t * t * (3 - 2 * t)
  return (x: number, y: number) => {
    const fx = x / scale
    const fy = y / scale
    const ix = Math.floor(fx)
    const iy = Math.floor(fy)
    const tx = ease(fx - ix)
    const ty = ease(fy - iy)
    const a = hash(ix, iy) * (1 - tx) + hash(ix + 1, iy) * tx
    const b = hash(ix, iy + 1) * (1 - tx) + hash(ix + 1, iy + 1) * tx
    return a * (1 - ty) + b * ty
  }
}

/**
 * An ellipse whose edge wanders: `amp` is how far it strays, as a fraction of the radius, so 0 is a true
 * ellipse. Seeded, so it always has the same outline. Returns a closed path.
 */
export function blobPath(cx: number, cy: number, rx: number, ry: number, seed: number, amp: number, n = 32): string {
  const noise = makeNoise(mulberry32(seed), 7, true)
  const f = (v: number) => Math.round(v * 10) / 10
  return (
    Array.from({ length: n }, (_, i) => {
      const a = (i / n) * Math.PI * 2
      const r = 1 + (noise(i / n) - 0.5) * 2 * amp
      return `${i ? 'L' : 'M'}${f(cx + Math.cos(a) * rx * r)} ${f(cy + Math.sin(a) * ry * r)}`
    }).join('') + 'Z'
  )
}
