import type { Pt, ScatterObject, StampObject } from '../model/types'
import { SCATTER_CATEGORIES, SCATTER_DEFAULTS, isStrokePreset } from '../model/scatter'
import { SPRITE_SCALE, brushStroke, getSprite, inkVariant, pickSprite, spriteVersion, spritesIn } from '../assets/sprites'
import type { Sprite } from '../assets/sprites'
import { mulberry32 } from '../util/prng'
import { flatten } from './geometry'
import { PointGrid } from './grid'
import { wedge } from './hachure'
import type { Stroke } from './hachure'
import { blobPath, cumLen, makeNoise, makeNoise2, onIntervals, slice } from './noise'
import { grey } from './tone'
import { wobbleOf } from '../model/wobble'
import { nearLine } from './linegeo'
import type { LineGeo } from './linegeo'

const n1 = (v: number) => Math.round(v * 10) / 10
const n2 = (v: number) => Math.round(v * 100) / 100
const rad = (deg: number) => (deg * Math.PI) / 180
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))
const smoothstep = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}

/** Sprites used while rendering a map, so each one is defined once and then referenced with <use>. */
export interface SpriteCollector {
  used: Map<string, Sprite>
  /** polylines of roads and paths, for settlements that line up with them */
  roads: Pt[][]
  /** every road, path and river, for keeping scatter clear of them */
  lines: LineGeo[]
  /** real-world metres per canvas pixel, or null when the map has no scale (scale bars and grids need it) */
  metersPerPx: number | null
  /** canvas size in px, so things that run off the map can stop adding detail once they leave it */
  canvas: { w: number; h: number }
}

export const spriteDefs = (used: Map<string, Sprite>) =>
  used.size
    ? `<defs>${[...used.values()]
        .map((s) => `<g id="spr-${s.id}"><g transform="translate(${-s.anchor.x} ${-s.anchor.y})">${s.markup}</g></g>`)
        .join('')}</defs>`
    : ''

// --- region geometry -------------------------------------------------------------------------

function segment(p: Pt, a: Pt, b: Pt) {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const l2 = dx * dx + dy * dy
  const t = l2 === 0 ? 0 : clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / l2, 0, 1)
  return { d: Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy)), angle: (Math.atan2(dy, dx) * 180) / Math.PI }
}

function polyDist(p: Pt, poly: Pt[], closed: boolean) {
  let d = Infinity
  const n = closed ? poly.length : poly.length - 1
  for (let i = 0; i < n; i++) d = Math.min(d, segment(p, poly[i], poly[(i + 1) % poly.length]).d)
  return poly.length === 1 ? Math.hypot(p.x - poly[0].x, p.y - poly[0].y) : d
}

function inPoly(p: Pt, poly: Pt[]) {
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]
    const b = poly[j]
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside
  }
  return inside
}

/** The outline as it is drawn: the control points, or a smooth curve through them when `smooth`. */
function curved(pts: Pt[], smooth: boolean, closed: boolean, step: number): Pt[] {
  if (!smooth || pts.length < 3) return pts
  return flatten(pts, true, step, closed).map((s) => s.p)
}

/** How far inside the region a point is (negative outside), taking clearings into account. */
function makeDepth(o: ScatterObject, u: number) {
  const R = o.radius * u
  const smooth = o.smooth ?? false
  const step = Math.max(2, 2 * u)
  const outline = curved(o.points, smooth, o.shape === 'polygon', step)
  const holes = o.holes.filter((h) => h.length >= 3).map((h) => curved(h, smooth, true, step))
  return {
    outline,
    holes,
    depth: (p: Pt) => {
      let depth = o.shape === 'brush' ? R - polyDist(p, outline, false) : (inPoly(p, outline) ? 1 : -1) * polyDist(p, outline, true)
      for (const h of holes) {
        const d = polyDist(p, h, true)
        depth = Math.min(depth, inPoly(p, h) ? -d : d)
      }
      return depth
    },
  }
}

/** The greyscale background of an area, with its clearings left open. */
export function scatterFill(o: ScatterObject, u: number): string {
  if (o.tone === undefined) return ''
  if (o.shape === 'polygon' ? o.points.length < 3 : o.points.length < 1) return ''
  const fill = grey(o.tone)
  const { outline, holes } = makeDepth(o, u)
  const path = (pts: Pt[], close: boolean) => pts.map((p, i) => `${i ? 'L' : 'M'}${n1(p.x)} ${n1(p.y)}`).join('') + (close ? 'Z' : pts.length === 1 ? 'h0' : '')
  const holePaths = holes.map((h) => path(h, true)).join('')
  if (o.shape === 'polygon') {
    return `<path d="${path(outline, true)}${holePaths}" fill="${fill}" fill-rule="evenodd" stroke="none"/>`
  }
  // a brush stroke is a fat round-capped line; clearings are punched out with a mask
  const width = n1(2 * o.radius * u)
  const stroke = (color: string) =>
    `<path d="${path(outline, false)}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`
  if (!holePaths) return stroke(fill)
  const id = `tone-${o.id}`
  return (
    `<mask id="${id}" maskUnits="userSpaceOnUse" x="-100000" y="-100000" width="200000" height="200000">${stroke('#fff')}<path d="${holePaths}" fill="#000"/></mask>` +
    `<g mask="url(#${id})">${stroke(fill)}</g>`
  )
}

// --- scatter ---------------------------------------------------------------------------------

interface Placed {
  sprite: Sprite
  x: number
  y: number
  rot: number
  skew: number
  sx: number
  sy: number
}

const placeTag = (pl: Placed) =>
  `<use href="#spr-${pl.sprite.id}" transform="translate(${n1(pl.x)} ${n1(pl.y)})${pl.rot ? ` rotate(${n1(pl.rot)})` : ''}${pl.skew ? ` skewX(${n1(pl.skew)})` : ''} scale(${n2(pl.sx)} ${n2(pl.sy)})"/>`

/** Points along a polyline (closed or open) roughly every `step` px, so a straight fence is built of short pieces. */
function densePath(corners: Pt[], closed: boolean, step: number): Pt[] {
  const out: Pt[] = []
  const n = closed ? corners.length : corners.length - 1
  for (let i = 0; i < n; i++) {
    const a = corners[i]
    const b = corners[(i + 1) % corners.length]
    const k = Math.max(1, Math.round(Math.hypot(b.x - a.x, b.y - a.y) / step))
    for (let j = 0; j < k; j++) out.push({ x: a.x + ((b.x - a.x) * j) / k, y: a.y + ((b.y - a.y) * j) / k })
  }
  if (!closed) out.push(corners[corners.length - 1])
  return out
}

/**
 * Fence rails and posts for some runs of points: each run is a hand-wobbled brush-ink rail with a post
 * every other point and one at each end, where the fence meets a gate. Shared by settlement fences and
 * stamp fences so they look the same. Returns markup, or '' when there is nothing to draw.
 */
function fenceInk(runs: Pt[][], frng: () => number, u: number, wob = 1): string {
  const jit = (a: number) => (frng() - 0.5) * 2 * a * wob
  let rails = ''
  let posts = ''
  for (const run of runs) {
    const pts = run.map((p) => ({ x: p.x + jit(0.18 * u), y: p.y + jit(0.18 * u) }))
    rails += brushStroke(pts, false, frng, 0.5 * u)
    for (let i = 0; i < run.length; i += 2) posts += `M${n1(run[i].x)} ${n1(run[i].y)}h0`
    posts += `M${n1(run[run.length - 1].x)} ${n1(run[run.length - 1].y)}h0`
  }
  if (!rails) return ''
  return (
    `<path d="${rails}" fill="#000" stroke="none"/>` +
    `<path d="${posts}" fill="none" stroke="#000" stroke-width="${n2(1.05 * u)}" stroke-linecap="round"/>`
  )
}

interface Result {
  markup: string
  ids: string[]
}

const cache = new Map<string, Result>()

function generate(o: ScatterObject, u: number, roads: Pt[][], lines: LineGeo[]): Result {
  const empty = { markup: '', ids: [] }
  const P = { ...SCATTER_DEFAULTS, ...o.params }
  // how hand-drawn the placed things are: the lean and stretch of sprites, the bow of blades, the looseness of hatching and rails
  const wob = wobbleOf(o)
  const strokes = isStrokePreset(o.preset)
  const cats = SCATTER_CATEGORIES[o.preset]
  const lists = [cats[0] ? spritesIn(cats[0]) : [], cats[1] ? spritesIn(cats[1]) : []]
  if (!strokes && !lists[0].length && !lists[1].length) return empty
  if (o.shape === 'polygon' ? o.points.length < 3 : o.points.length < 1) return empty

  const rng = mulberry32(o.seed)
  const { outline, depth: depthAt } = makeDepth(o, u)
  const R = o.radius * u
  const xs = outline.map((p) => p.x)
  const ys = outline.map((p) => p.y)
  const pad = o.shape === 'brush' ? R : 0
  const bx = Math.min(...xs) - pad
  const by = Math.min(...ys) - pad
  const bw = Math.max(...xs) + pad - bx
  const bh = Math.max(...ys) + pad - by

  // Size × stretches the whole picture: the gaps between sprites and the thinned-out edge grow with the sprites,
  // so a wood looks as dense at any size. (Ink strokes, which are not sprites, are not stretched.)
  const k = strokes ? 1 : P.scale
  const edge = P.edgeFalloff * u * k
  // exclusion mask: nothing is placed on or right beside a road, path or river
  const avoid = (o.params.avoid ?? o.preset !== 'hatch') && lines.length > 0
  const clearance = (o.params.avoidMargin ?? 2) * u
  const blocked = (x: number, y: number) => avoid && lines.some((g) => nearLine(g, x, y, clearance))
  // clumps and patches are measured against the size of what is placed: sprites are larger than ink strokes
  const sized = strokes ? 1 : SPRITE_SCALE
  const clumpNoise = makeNoise2(o.seed ^ 0x1234567, 14 * u * sized * k)
  const patchNoise = makeNoise2(o.seed ^ 0x7654321, 40 * u * SPRITE_SCALE * k)
  /** chance that something is placed at this depth and spot: sparse at the edge, optionally clumped */
  const chance = (x: number, y: number, depth: number) => {
    let p = edge > 0 ? 0.12 + 0.88 * Math.min(1, depth / edge) ** 0.8 : 1
    if (P.clump > 0) p *= 1 - P.clump + P.clump * smoothstep(0.4, 0.65, clumpNoise(x, y))
    return p
  }

  // --- line hatching: parallel inked strokes filling the area, like the hill hachures -------------
  if (o.preset === 'hatch') {
    const th = rad(P.angle)
    const dir = { x: Math.cos(th), y: Math.sin(th) }
    const perp = { x: -dir.y, y: dir.x }
    const corners = [
      { x: bx, y: by },
      { x: bx + bw, y: by },
      { x: bx, y: by + bh },
      { x: bx + bw, y: by + bh },
    ]
    const dd = corners.map((c) => c.x * dir.x + c.y * dir.y)
    const pp = corners.map((c) => c.x * perp.x + c.y * perp.y)
    const sp = (P.spacing * u) / Math.sqrt(Math.max(0.1, P.density))
    const len = P.length * u * P.scale
    const w0 = P.weight * 1.4 * u
    const wedges: string[] = []
    for (let p = Math.min(...pp); p < Math.max(...pp) && wedges.length < 40000; p += sp * (0.65 + 0.7 * rng())) {
      for (let d = Math.min(...dd) - rng() * len; d < Math.max(...dd); ) {
        const L = len * (0.75 + 0.5 * rng())
        const gap = len * (0.12 + 0.3 * rng())
        const accept = rng()
        const tilt = (rng() - 0.5) * 2
        const r1 = rng() - 0.5
        const r2 = rng() - 0.5
        const pressure = 0.75 + 0.5 * rng()
        const a = { x: dir.x * d + perp.x * p, y: dir.y * d + perp.y * p }
        d += L + gap
        const depth = depthAt(a)
        if (depth < 0 || accept > chance(a.x, a.y, depth) || blocked(a.x, a.y)) continue
        const ang = th + rad(tilt * P.rotateJitter * wob)
        const sd = { x: Math.cos(ang), y: Math.sin(ang) }
        // stop where the stroke would leave the area
        let tEnd = 1
        for (let t = 0.1; t <= 1.001; t += 0.1) {
          if (depthAt({ x: a.x + sd.x * L * t, y: a.y + sd.y * L * t }) < 0) {
            tEnd = t - 0.1
            break
          }
        }
        if (tEnd * L < 2 * u) continue
        const st: Stroke = { a, b: { x: a.x + sd.x * L * tEnd, y: a.y + sd.y * L * tEnd }, b1: L * 0.09 * r1 * wob, b2: L * 0.09 * r2 * wob }
        wedges.push(wedge(st, w0 * pressure))
      }
    }
    return { markup: wedges.length ? `<g fill="#000" stroke="none"><path d="${wedges.join('')}"/></g>` : '', ids: [] }
  }

  const r = (P.spacing * u * k) / Math.sqrt(Math.max(0.1, P.density))
  const candidates = Math.min(90000, Math.ceil((bw * bh) / (r * r) * 3.2))
  const grid = new PointGrid<Pt>(r)
  const placed: Placed[] = []
  const tufts: string[] = []

  for (let i = 0; i < candidates && placed.length + tufts.length < 20000; i++) {
    const x = bx + rng() * bw
    const y = by + rng() * bh
    const accept = rng()
    const pickCat = rng()
    const pickSpr = rng()
    const sizeR = rng()
    const flipR = rng()
    const rotR = rng()
    const inkR = rng()
    const skewR = rng()
    const stretchR = rng()
    const depth = depthAt({ x, y })
    if (depth < 0 || accept > chance(x, y, depth)) continue
    if (blocked(x, y)) continue
    if (grid.find(x, y, r)) continue
    grid.add({ x, y })

    // --- grass: a tuft of tapered blades -----------------------------------------------------
    if (o.preset === 'grass') {
      const blades = 3 + Math.floor(rng() * 4)
      const height = P.length * u * P.scale * (1 + (sizeR * 2 - 1) * P.sizeJitter)
      const w0 = P.weight * 1.4 * u
      const lean = (rotR - 0.5) * 0.5
      for (let j = 0; j < blades; j++) {
        const t = blades === 1 ? 0 : j / (blades - 1) - 0.5
        const ang = t * 1.5 + lean + (rng() - 0.5) * 0.25 * wob
        const len = height * (0.55 + 0.5 * rng()) * (1 - 0.35 * Math.abs(t))
        const a = { x: x + t * 1.1 * u + (rng() - 0.5) * 0.4 * u, y }
        const b = { x: a.x + Math.sin(ang) * len, y: a.y - Math.cos(ang) * len }
        // blades curve outwards from the centre of the tuft
        const bow = len * 0.22 * (t >= 0 ? 1 : -1) * (0.4 + rng() * 0.8) * wob
        tufts.push(wedge({ a, b, b1: bow * 0.4, b2: bow }, w0 * (0.75 + 0.5 * rng())))
      }
      continue
    }

    // --- sprites -------------------------------------------------------------------------------
    let list = lists[0]
    if (lists[1].length) {
      const second = clamp(P.mix + (patchNoise(x, y) - 0.5) * 2 * P.patches * 0.8, 0, 1)
      list = pickCat < second ? lists[1] : lists[0]
      if (!list.length) list = lists[0].length ? lists[0] : lists[1]
    }
    let sprite = pickSprite(list, pickSpr)
    if (!sprite) continue
    // a share of trees are drawn solid black; conifers more often than broadleaves
    if (P.inkShare > 0 && sprite.ink && inkR < P.inkShare * (sprite.category === 'trees/conifer' ? 1 : 0.2)) sprite = inkVariant(sprite) ?? sprite

    let rot = (rotR - 0.5) * 2 * P.rotateJitter
    if (sprite.rotates && P.alignToRoads && roads.length) {
      // line up with the nearest road when one is close, otherwise keep the small random tilt
      let best = Infinity
      let angle = 0
      for (const road of roads)
        for (let k = 0; k < road.length - 1; k++) {
          const s = segment({ x, y }, road[k], road[k + 1])
          if (s.d < best) {
            best = s.d
            angle = s.angle
          }
        }
      if (best < 60 * u * SPRITE_SCALE) rot += ((((angle + 90) % 180) + 180) % 180) - 90
    }
    const scale = (P.scale * (1 + (sizeR * 2 - 1) * P.sizeJitter) * sprite.size * u) / sprite.box.h
    // upright sprites get a little lean and stretch so no two trees are exact copies
    const hand = !sprite.rotates
    const stretch = hand ? Math.sqrt(1 + (stretchR - 0.5) * 0.2 * wob) : 1
    placed.push({
      sprite,
      x,
      y,
      rot,
      skew: hand ? (skewR - 0.5) * 8 * wob : 0,
      sx: (P.flip && flipR < 0.5 ? -scale : scale) / stretch,
      sy: scale * stretch,
    })
  }

  if (o.preset === 'grass') {
    return { markup: tufts.length ? `<g fill="#000" stroke="none"><path d="${tufts.join('')}"/></g>` : '', ids: [] }
  }

  // --- fence round a settlement ---------------------------------------------------------------------
  // Drawn first so the buildings, which have a white body, sit over the fence behind them. It uses its own
  // random sequence, so switching it on or off never moves a single building. It breaks wherever a road or
  // river crosses the outline, which leaves a gap for the road to pass through.
  let fences = ''
  if (o.preset === 'settlement' && P.fence === 'boundary') {
    const step = 2.4 * u
    const runs: Pt[][] = []
    let cur: Pt[] = []
    for (const p of densePath(outline, o.shape === 'polygon', step)) {
      if (blocked(p.x, p.y)) {
        if (cur.length > 1) runs.push(cur)
        cur = []
      } else cur.push(p)
    }
    if (cur.length > 1) runs.push(cur)
    fences = fenceInk(runs, mulberry32(o.seed ^ 0xfe3ce), u, wob)
  }

  // back to front so nearer sprites hide the ones behind them
  placed.sort((a, b) => a.y - b.y)
  return {
    markup: `${fences ? `<g>${fences}</g>` : ''}<g>${placed.map(placeTag).join('')}</g>`,
    ids: [...new Set(placed.map((s) => s.sprite.id))],
  }
}

export function scatterMarkup(o: ScatterObject, u: number, ctx: SpriteCollector): string {
  const useRoads = o.params.alignToRoads && o.preset === 'settlement'
  const roads = useRoads ? ctx.roads : []
  const lines = o.params.avoid ?? o.preset !== 'hatch' ? ctx.lines : []
  // a cheap fingerprint of the lines, so the cache notices when a road or river moves
  const linesKey = lines.map((g) => `${g.half}:${g.pts.length}:${Math.round(g.pts.reduce((s, p) => s + p.x * 3 + p.y, 0))}`).join(',')
  const key = `${u}|${spriteVersion()}|${useRoads ? JSON.stringify(roads) : ''}|${linesKey}|${JSON.stringify(o)}`
  let hit = cache.get(key)
  if (!hit) {
    hit = generate(o, u, roads, lines)
    cache.set(key, hit)
    if (cache.size > 120) cache.delete(cache.keys().next().value!)
  }
  for (const id of hit.ids) {
    const s = getSprite(id)
    if (s) ctx.used.set(id, s)
  }
  return hit.markup
}

// --- stamp -----------------------------------------------------------------------------------

export function stampMarkup(o: StampObject, u: number, ctx: SpriteCollector): string {
  const base = getSprite(o.sprite)
  const sprite = base && o.ink ? (inkVariant(base) ?? base) : base
  const at = o.points[0]
  if (!sprite || !at) return ''
  ctx.used.set(sprite.id, sprite)
  const scale = (o.scale * sprite.size * u) / sprite.box.h
  let out = ''

  // Wobble is the lean and stretch of the sprite itself, as on a placed tree: clean unless asked for.
  // Fences have always had a hand, so they keep it unless wobble is set explicitly.
  const wobble = wobbleOf(o)
  const fenceWobble = o.wobble ?? 1
  const hrng = mulberry32(o.seed ^ 0x57a3)
  const skew = wobble ? (hrng() - 0.5) * 8 * wobble : 0
  const stretch = wobble ? Math.sqrt(1 + (hrng() - 0.5) * 0.2 * wobble) : 1

  // the middle of what is drawn, which for a building standing on its base is above the anchor
  const k = scale
  const off = { x: (sprite.box.w / 2 - sprite.anchor.x) * k * (o.flip ? -1 : 1), y: (sprite.box.h / 2 - sprite.anchor.y) * k }
  const ang = (o.rotation * Math.PI) / 180
  const cos = Math.cos(ang)
  const sin = Math.sin(ang)
  const c: Pt = { x: at.x + off.x * cos - off.y * sin, y: at.y + off.x * sin + off.y * cos }

  if (o.tone !== undefined) {
    // a patch of ground under the sprite: a flat ellipse where a building stands on its base, a rounder patch round a plan-view one
    const w = sprite.box.w * k
    const h = sprite.box.h * k
    const plan = sprite.rotates
    const rx = plan ? Math.max(w, h) * 0.72 : w * 0.78
    const ry = plan ? rx : rx * 0.4
    const cx0 = plan ? c.x : at.x
    const cy0 = plan ? c.y : at.y - ry * 0.25
    out += `<path d="${blobPath(cx0, cy0, rx, ry, o.seed ^ 0x6f1d, 0.22 * wobble)}" fill="${grey(o.tone)}" stroke="none"/>`
  }

  if (o.fence.enabled && o.fence.style === 'rails') {
    // a square yard of rails and posts round the sprite, with a gate in the middle of the front edge
    const R = o.fence.radius * u
    // local corners, y down; the front edge is +y. Rotating about the stamp keeps the gate on its front
    const local = (lx: number, ly: number): Pt => ({ x: c.x + lx * cos - ly * sin, y: c.y + lx * sin + ly * cos })
    const gate = Math.min(0.16 * 2 * R, 4 * u)
    const corners = [local(gate, R), local(R, R), local(R, -R), local(-R, -R), local(-R, R), local(-gate, R)]
    out += fenceInk([densePath(corners, false, 2.4 * u)], mulberry32(o.seed ^ 0xfe3ce), u, fenceWobble)
  } else if (o.fence.enabled) {
    // a hand-drawn dashed ring, as around a fort or camp
    const rng = mulberry32(o.seed)
    const R = o.fence.radius * u
    const wob = makeNoise(rng, 8, true)
    const ring: Pt[] = Array.from({ length: 61 }, (_, i) => {
      const a = (i / 60) * Math.PI * 2
      const rr = R * (1 + (wob(i / 60) - 0.5) * 0.06 * fenceWobble)
      return { x: at.x + Math.cos(a) * rr, y: at.y + Math.sin(a) * rr }
    })
    const cum = cumLen(ring)
    const parts = onIntervals(cum[cum.length - 1], (i) => (i % 2 === 0 ? (3 + 2 * rng()) * u : (2 + 1.5 * rng()) * u), rng() * 6 * u).map(([a, b]) =>
      slice(ring, cum, a, b).map((p, j) => `${j ? 'L' : 'M'}${n1(p.x)} ${n1(p.y)}`).join(''),
    )
    out += `<path d="${parts.join('')}" fill="none" stroke="#000" stroke-width="${n2(0.8 * u)}" stroke-linecap="round" stroke-linejoin="round"/>`
  }
  out += placeTag({ sprite, x: at.x, y: at.y, rot: o.rotation, skew, sx: (o.flip ? -scale : scale) / stretch, sy: scale * stretch })
  return out
}
