import type { BridgeObject, BridgeVariant, LineObject, Project, Pt } from './types'
import { flatten } from '../render/geometry'
import type { Sample } from '../render/geometry'
import { outerHalf } from '../render/linegeo'
import { newId, newSeed } from '../util/prng'

const ROADS = new Set<LineObject['preset']>(['mainRoad', 'secondaryRoad', 'track', 'trail'])
const VARIANT: Partial<Record<LineObject['preset'], BridgeVariant>> = { mainRoad: 'stone', secondaryRoad: 'wooden', track: 'wooden', trail: 'foot' }
/** how far a bridge deck runs past each bank, in (u); generous so the bridge reads clearly on the road */
const OVERHANG = 3.4
/** how much wider than the road the deck is, per side, in (u) */
const SHOULDER = 1.6

/** Where a road or path crosses a river, and a bridge that would fit it. */
export interface Crossing {
  roadId: string
  riverId: string
  point: Pt
  /** direction of the road at the crossing, in degrees */
  angle: number
  /** (u) */
  length: number
  /** (u) */
  width: number
  variant: BridgeVariant
  /** the layer a bridge should go in: the upper of the road's and the river's */
  layerId: string
}

interface Entry {
  o: LineObject
  samples: Sample[]
  layerIndex: number
  layerId: string
}

function collect(p: Project, u: number, want: (o: LineObject) => boolean): Entry[] {
  const out: Entry[] = []
  p.layers.forEach((l, layerIndex) => {
    if (!l.visible) return
    for (const o of l.objects)
      if (o.type === 'Line' && o.points.length >= 2 && want(o))
        out.push({ o, samples: flatten(o.points, o.smooth, Math.max(1.5 * u, 2)), layerIndex, layerId: l.id })
  })
  return out
}

/** Intersection of segments a1–a2 and b1–b2, or null. */
function intersect(a1: Pt, a2: Pt, b1: Pt, b2: Pt): Pt | null {
  const d = (a2.x - a1.x) * (b2.y - b1.y) - (a2.y - a1.y) * (b2.x - b1.x)
  if (Math.abs(d) < 1e-9) return null
  const t = ((b1.x - a1.x) * (b2.y - b1.y) - (b1.y - a1.y) * (b2.x - b1.x)) / d
  const s = ((b1.x - a1.x) * (a2.y - a1.y) - (b1.y - a1.y) * (a2.x - a1.x)) / d
  if (t < 0 || t > 1 || s < 0 || s > 1) return null
  return { x: a1.x + t * (a2.x - a1.x), y: a1.y + t * (a2.y - a1.y) }
}

/** Every place a road, track or trail crosses a river. */
export function findCrossings(p: Project): Crossing[] {
  const u = p.styleSheet.unit
  const roads = collect(p, u, (o) => ROADS.has(o.preset))
  const rivers = collect(p, u, (o) => o.preset === 'river')
  const found: Crossing[] = []
  for (const road of roads) {
    for (const river of rivers) {
      const here: Pt[] = []
      for (let i = 0; i < road.samples.length - 1; i++) {
        const a1 = road.samples[i].p
        const a2 = road.samples[i + 1].p
        for (let j = 0; j < river.samples.length - 1; j++) {
          const b1 = river.samples[j].p
          const b2 = river.samples[j + 1].p
          const pt = intersect(a1, a2, b1, b2)
          // a smoothed line can graze the river twice in a row; keep one crossing per few units
          if (!pt || here.some((q) => Math.hypot(q.x - pt.x, q.y - pt.y) < 4 * u)) continue
          here.push(pt)
          const rd = { x: a2.x - a1.x, y: a2.y - a1.y }
          const vd = { x: b2.x - b1.x, y: b2.y - b1.y }
          const rl = Math.hypot(rd.x, rd.y) || 1
          const vl = Math.hypot(vd.x, vd.y) || 1
          // the road must cross the water at a decent angle, or the span would be absurdly long
          const sin = Math.max(0.35, Math.abs(rd.x * vd.y - rd.y * vd.x) / (rl * vl))
          const s = river.samples[j]
          const wa = river.o.widths?.[s.seg] ?? 1
          const wb = river.o.widths?.[s.seg + 1] ?? wa
          const riverHalf = outerHalf(river.o, u, (wa + (wb - wa) * s.t) * 1.06)
          const roadHalf = outerHalf(road.o, u)
          found.push({
            roadId: road.o.id,
            riverId: river.o.id,
            point: pt,
            angle: (Math.atan2(rd.y, rd.x) * 180) / Math.PI,
            length: (2 * riverHalf) / sin / u + 2 * OVERHANG,
            width: (2 * roadHalf) / u + 2 * SHOULDER,
            variant: VARIANT[road.o.preset] ?? 'wooden',
            layerId: road.layerIndex >= river.layerIndex ? road.layerId : river.layerId,
          })
        }
      }
    }
  }
  return found
}

export function createBridge(at: Pt, angle: number, length: number, width: number, variant: BridgeVariant, index: number): BridgeObject {
  return {
    id: newId(),
    type: 'Bridge',
    name: `Bridge ${index}`,
    seed: newSeed(),
    points: [at],
    angle,
    length,
    width,
    variant,
  }
}

/** The crossing closest to `at` within `reach` px, if any. */
export function nearestCrossing(p: Project, at: Pt, reach: number): Crossing | null {
  let best: Crossing | null = null
  let bestD = reach
  for (const c of findCrossings(p)) {
    const d = Math.hypot(c.point.x - at.x, c.point.y - at.y)
    if (d < bestD) {
      best = c
      bestD = d
    }
  }
  return best
}

/**
 * Add a bridge at every crossing that does not have one yet. Mutates `draft`; returns how many were added.
 * Existing bridges anywhere within a few units of a crossing count as covering it, so this is safe to repeat.
 */
export function addBridgesAtCrossings(draft: Project, variantOverride?: BridgeVariant): number {
  const u = draft.styleSheet.unit
  const existing = draft.layers.flatMap((l) => l.objects.filter((o) => o.type === 'Bridge').map((o) => o.points[0]))
  let added = 0
  for (const c of findCrossings(draft)) {
    if (existing.some((q) => Math.hypot(q.x - c.point.x, q.y - c.point.y) < 5 * u)) continue
    const layer = draft.layers.find((l) => l.id === c.layerId)
    if (!layer || layer.locked) continue
    const total = draft.layers.reduce((n, l) => n + l.objects.length, 0)
    layer.objects.push(createBridge(c.point, c.angle, c.length, c.width, variantOverride ?? c.variant, total + 1))
    existing.push(c.point)
    added++
  }
  return added
}

