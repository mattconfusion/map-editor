import type { MapObject } from '../model/types'
import { getSprite } from '../assets/sprites'
import { REAL_UNIT_M } from '../model/units'
import { outlineD } from '../render/geometry'
import { textWidth } from '../render/text'

/** Smallest size, in screen pixels, of anything that can be clicked, however small it is drawn. */
export const MIN_HIT_PX = 14

/** The invisible shape laid over an object to catch clicks, in document coordinates. `fill` = clickable inside, not just on its outline. */
export type HitShape =
  | { kind: 'circle'; cx: number; cy: number; r: number; fill: true }
  | { kind: 'rect'; x: number; y: number; w: number; h: number; angle: number; ax: number; ay: number; fill: true }
  | { kind: 'path'; d: string; width: number; fill: boolean }

export interface HitContext {
  /** the project's line-weight unit, in px */
  u: number
  zoom: number
  /** real-world metres per canvas pixel, for sizing scale bars; null without a map scale */
  metersPerPx: number | null
}

/** Grow a box about its centre so neither side is smaller than `min`. */
function atLeast(x: number, y: number, w: number, h: number, min: number) {
  const nw = Math.max(w, min)
  const nh = Math.max(h, min)
  return { x: x - (nw - w) / 2, y: y - (nh - h) / 2, w: nw, h: nh }
}

export function hitShape(o: MapObject, c: HitContext): HitShape {
  const min = MIN_HIT_PX / c.zoom
  const { u } = c
  const p = o.points[0]

  switch (o.type) {
    case 'Compass':
      return { kind: 'circle', cx: p.x, cy: p.y, r: Math.max((o.size * u) / 2, min / 2), fill: true }

    case 'ScaleBar': {
      const len = c.metersPerPx ? (o.segments * o.segmentValue * REAL_UNIT_M[o.unit]) / c.metersPerPx : 200
      const h = o.height * u + o.fontSize * u * 1.8
      const b = atLeast(p.x - 3 * u, p.y - o.height * u - 2 * u, len + 6 * u, h + 4 * u, min)
      return { kind: 'rect', ...b, angle: 0, ax: p.x, ay: p.y, fill: true }
    }

    case 'Label': {
      const fs = o.size * u
      if (o.points.length > 1) return { kind: 'path', d: outlineD(o), width: Math.max(min, fs * 1.7), fill: false }
      // a straight label is clickable over the box its text fills, with some room around it
      const lines = (o.caps ? o.text.toUpperCase() : o.text).split('\n')
      const w = Math.max(fs, ...lines.map((l) => textWidth(l, fs, o.spacing))) * 1.12 + fs * 0.6
      const h = lines.length * fs * 1.15 + fs * 0.5
      const x0 = o.align === 'start' ? p.x - fs * 0.3 : o.align === 'end' ? p.x - w + fs * 0.3 : p.x - w / 2
      const b = atLeast(x0, p.y - h / 2, w, h, min)
      return { kind: 'rect', ...b, angle: o.rotation, ax: p.x, ay: p.y, fill: true }
    }

    case 'Bridge': {
      const b = atLeast(p.x - (o.length * u) / 2 - u, p.y - (o.width * u) / 2 - u, o.length * u + 2 * u, o.width * u + 2 * u, min)
      return { kind: 'rect', ...b, angle: o.angle, ax: p.x, ay: p.y, fill: true }
    }

    case 'Stamp': {
      const sprite = getSprite(o.sprite)
      const r = sprite ? ((o.scale * sprite.size * u) / 2) * Math.max(1, sprite.box.w / sprite.box.h) : 6 * u
      return { kind: 'circle', cx: p.x, cy: p.y, r: Math.max(r, min / 2), fill: true }
    }

    case 'Arrow':
      return { kind: 'path', d: outlineD(o), width: Math.max(min, o.kind === 'block' ? o.bodyWidth * u * 1.3 : 0), fill: false }

    case 'Scatter':
      // an area is selectable from anywhere inside; a brush stroke across its full width
      return { kind: 'path', d: outlineD(o), width: o.shape === 'brush' ? Math.max(min, 2 * o.radius * u) : min, fill: o.shape === 'polygon' }

    case 'Line':
    case 'Hill':
      return { kind: 'path', d: outlineD(o), width: min, fill: false }
  }
}

/**
 * Stacking order of the click-catching shapes, lowest first. Big filled areas go underneath, so a forest
 * never swallows a click meant for the bridge, label or building sitting on it. Within each group the
 * order is the order the objects are drawn in, so what you see on top is what you click.
 */
export const hitPriority = (o: MapObject): number => (o.type === 'Scatter' ? 0 : 1)
