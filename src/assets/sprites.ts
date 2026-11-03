import type { Pt } from '../model/types'
import { mulberry32 } from '../util/prng'
import { makeNoise } from '../render/noise'

/**
 * Sprites are black line art with a white fill so overlapping sprites occlude each other.
 * `markup` is SVG content in the sprite's own coordinates; `anchor` is its base point (the point
 * that sits on the map and is used for back-to-front sorting).
 */
export interface Sprite {
  id: string
  name: string
  category: string
  markup: string
  /** size of the sprite's own coordinate box */
  box: { w: number; h: number }
  anchor: Pt
  /** default height on the map, in (u) */
  size: number
  /** relative chance of being picked when scattering */
  weight: number
  /** plan-view sprites (buildings, forts) can be rotated to follow a road; elevation sprites (trees) stay upright */
  rotates: boolean
  /** solid black version of the sprite (trees), for the "filled" share of a forest */
  ink?: string
  external?: boolean
}

/** Placeholder sprites and everything measured in sprite sizes (spacing, brush, fence) are this many times their original size. */
export const SPRITE_SCALE = 2

export const CATEGORIES = ['trees/conifer', 'trees/deciduous', 'tufts', 'buildings', 'outposts', 'symbols'] as const


// --- placeholder art -------------------------------------------------------------------------

const f1 = (v: number) => Math.round(v * 10) / 10
const jit = (rng: () => number, a: number) => (rng() - 0.5) * 2 * a

interface TreeArt {
  markup: string
  /** the same tree as a solid black silhouette with white detail strokes */
  ink: string
}

/** A path through `pts`, closed unless asked otherwise. */
const tpath = (pts: Pt[], close = true) => pts.map((p, i) => `${i ? 'L' : 'M'}${f1(p.x)} ${f1(p.y)}`).join('') + (close ? 'Z' : '')

/**
 * Trees are drawn the way the buildings are, through the same brush-ink process (`inked`): a white body with a
 * variable-width brush outline, solid-ink shadows and trunks, tapered brush strokes for the foliage. `ROOF`
 * marks the foliage shape, which turns black (with white strokes) for the dark variant of the tree, as a
 * building's roof does.
 */
function treeArt(body: string, seed: number): TreeArt {
  return { markup: `<g>${inked(body, seed, false)}</g>`, ink: `<g>${inked(body, seed, true)}</g>` }
}

/**
 * A conifer: a stack of ragged-edged tiers, each with a ragged strip of solid ink down its shaded (right) side and
 * a few brush strokes on the lit side, on a trunk of solid ink. Seeded, so each variant differs but is always the same.
 */
function handConifer(seed: number, w: number, h: number, tiers: number): TreeArt {
  const rng = mulberry32(seed)
  const cx = w / 2 + jit(rng, 0.4)
  const trunk = 2.6 + rng() * 1.2
  const top = 0.8
  const bottom = h - trunk
  const tierH = (bottom - top) / (1 + (tiers - 1) * 0.62)
  const step = tierH * 0.62
  let body = `<path d="${tpath([{ x: cx - 1.2, y: h }, { x: cx + 1.2, y: h }, { x: cx + 0.55, y: bottom - 0.8 }, { x: cx - 0.55, y: bottom - 0.8 }])}" ${DARK}/>`
  // bottom tier first so the upper tiers overlap it
  for (let i = tiers - 1; i >= 0; i--) {
    const apexY = top + i * step
    const baseY = apexY + tierH * (0.95 + rng() * 0.1)
    const hw = (w / 2) * (0.5 + (0.5 * i) / Math.max(1, tiers - 1)) * (0.9 + rng() * 0.2)
    const A = { x: cx + jit(rng, 0.5), y: apexY }
    const R = { x: cx + hw * (0.92 + rng() * 0.16), y: baseY }
    const L = { x: cx - hw * (0.92 + rng() * 0.16), y: baseY }
    // ragged lower edge, right to left
    const tipCount = 3 + Math.floor(rng() * 2)
    const tips: Pt[] = []
    for (let k = 1; k <= tipCount; k++) {
      tips.push({ x: R.x + ((L.x - R.x) * k) / (tipCount + 1) + jit(rng, 0.4), y: baseY + (k % 2 ? -(0.8 + rng() * 0.9) : 0.2 + rng() * 0.7) })
    }
    body += `<path d="${tpath([A, R, ...tips, L])}" ${ROOF}/>`
    // the shaded side: a ragged wedge of solid ink along the right edge
    const shadow = [{ x: A.x + 0.5, y: apexY + tierH * 0.12 }, R, { x: cx + hw * 0.3, y: baseY - 0.5 }, { x: cx + hw * 0.04, y: apexY + tierH * 0.62 }]
    body += `<path d="${tpath(shadow)}" ${DARK}/>`
    // brush strokes for the foliage on the lit side
    if (hw > 2.4) {
      let hatch = ''
      for (let j = 0; j < 3; j++) {
        const t = 0.36 + 0.2 * j + jit(rng, 0.03)
        const y = apexY + (baseY - apexY) * t
        const x0 = A.x + (L.x - A.x) * t
        hatch += `M${f1(x0 + 0.8)} ${f1(y)}L${f1(x0 + hw * t * 0.55)} ${f1(y + 1.6 + rng())}`
      }
      body += `<path d="${hatch}" ${RLINE}/>`
    }
  }
  return treeArt(body, seed)
}

/**
 * A broadleaf: a lumpy crown with a crescent of solid-ink shadow on its lower right, brush strokes of foliage on
 * the lit upper left, and a tapered trunk of solid ink.
 */
function handDecid(seed: number, w: number, h: number): TreeArt {
  const rng = mulberry32(seed)
  const cx = w / 2
  const cy = h * 0.4 + jit(rng, 0.6)
  const rx = w * (0.4 + rng() * 0.06)
  const ry = h * (0.3 + rng() * 0.04)
  const n = 8 + Math.floor(rng() * 2)
  const ring = Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2 - Math.PI / 2 + jit(rng, 0.16)
    const r = 0.86 + rng() * 0.26
    return { x: cx + Math.cos(a) * rx * r, y: cy + Math.sin(a) * ry * r }
  })
  let crown = `M${f1(ring[0].x)} ${f1(ring[0].y)}`
  for (let i = 0; i < n; i++) {
    const a = ring[i]
    const b = ring[(i + 1) % n]
    const mx = (a.x + b.x) / 2
    const my = (a.y + b.y) / 2
    const ox = mx - cx
    const oy = my - cy
    const ol = Math.hypot(ox, oy) || 1
    const bump = Math.hypot(b.x - a.x, b.y - a.y) * (0.24 + rng() * 0.16)
    crown += `Q${f1(mx + (ox / ol) * bump)} ${f1(my + (oy / ol) * bump)} ${f1(b.x)} ${f1(b.y)}`
  }
  crown += 'Z'
  const baseY = cy + ry * 0.72
  const lean = jit(rng, 0.7)
  let body = `<path d="${tpath([{ x: cx - 1.3, y: h }, { x: cx + 1.3, y: h }, { x: cx + 0.6 + lean, y: baseY }, { x: cx - 0.6 + lean, y: baseY }])}" ${DARK}/>`
  body += `<path d="${crown}" ${ROOF}/>`
  const deg = Math.PI / 180
  const on = (angle: number, r: number): Pt => ({ x: cx + Math.cos(angle * deg) * rx * r, y: cy + Math.sin(angle * deg) * ry * r })
  // a crescent of solid ink down the right of the crown
  const outer: Pt[] = []
  const inner: Pt[] = []
  // up the right-hand side, so it reads as shade and not as a mouth
  for (let a = -62; a <= 72; a += 14) {
    outer.push(on(a, 0.8))
    inner.push(on(a, 0.46 + 0.08 * rng()))
  }
  body += `<path d="${tpath([...outer, ...inner.reverse()])}" ${DARK}/>`
  // long brush strokes following the lit upper-left of the crown
  let lit = ''
  for (const r of [0.74, 0.52]) {
    const a0 = 190 + rng() * 14
    const pts: Pt[] = []
    for (let j = 0; j <= 4; j++) pts.push(on(a0 + j * 17, r))
    lit += tpath(pts, false)
  }
  body += `<path d="${lit}" ${RLINE}/>`
  return treeArt(body, seed)
}

const tree = (id: string, category: string, art: TreeArt, w: number, h: number, size: number, weight: number): Sprite => ({
  id,
  name: id,
  category,
  markup: art.markup,
  ink: art.ink,
  box: { w, h },
  anchor: { x: w / 2, y: h },
  size: size * SPRITE_SCALE,
  weight,
  rotates: false,
})

const tuft = (id: string, d: string, weight: number): Sprite => ({
  id,
  name: id,
  category: 'tufts',
  markup: `<path d="${d}" fill="none" stroke="#000" stroke-width="0.5" stroke-linecap="round"/>`,
  box: { w: 12, h: 8 },
  anchor: { x: 6, y: 8 },
  size: 2.6 * SPRITE_SCALE,
  weight,
  rotates: false,
})

const f2 = (v: number) => Math.round(v * 100) / 100

interface Poly {
  pts: Pt[]
  closed: boolean
}

/**
 * Turn a path into hand-wobbled polylines: every vertex lands a little off, and straight runs are broken
 * into short pieces that wander sideways. Quadratic curves are flattened. Seeded by `rng`.
 */
function roughPolys(d: string, rng: () => number, amp: number): Poly[] {
  const polys: Poly[] = []
  let cur: Poly | null = null
  const jv = (p: Pt): Pt => ({ x: p.x + jit(rng, amp * 1.1), y: p.y + jit(rng, amp * 1.1) })
  let orig: Pt = { x: 0, y: 0 }
  let jcur: Pt = { x: 0, y: 0 }
  let origStart: Pt = orig
  let jStart: Pt = jcur
  const line = (to: Pt) => {
    const dx = to.x - jcur.x
    const dy = to.y - jcur.y
    const len = Math.hypot(dx, dy) || 1
    const n = Math.max(1, Math.round(len / 2.4))
    for (let k = 1; k < n; k++) {
      const t = k / n
      const off = jit(rng, amp * 0.8)
      cur?.pts.push({ x: jcur.x + dx * t - (dy / len) * off, y: jcur.y + dy * t + (dx / len) * off })
    }
    cur?.pts.push(to)
    jcur = to
  }
  for (const m of d.matchAll(/([MLHVQZ])([^MLHVQZ]*)/g)) {
    const nums = (m[2].match(/-?\d*\.?\d+/g) ?? []).map(Number)
    switch (m[1]) {
      case 'M':
        orig = { x: nums[0], y: nums[1] }
        jcur = jv(orig)
        origStart = orig
        jStart = jcur
        cur = { pts: [jcur], closed: false }
        polys.push(cur)
        break
      case 'L':
        orig = { x: nums[0], y: nums[1] }
        line(jv(orig))
        break
      case 'H':
        orig = { x: nums[0], y: orig.y }
        line(jv(orig))
        break
      case 'V':
        orig = { x: orig.x, y: nums[0] }
        line(jv(orig))
        break
      case 'Q': {
        const c = { x: nums[0], y: nums[1] }
        const to = { x: nums[2], y: nums[3] }
        for (let k = 1; k < 5; k++) {
          const t = k / 5
          const q = (a: number, b: number, e: number) => (1 - t) * (1 - t) * a + 2 * (1 - t) * t * b + t * t * e
          line({ x: q(orig.x, c.x, to.x) + jit(rng, amp * 0.5), y: q(orig.y, c.y, to.y) + jit(rng, amp * 0.5) })
        }
        orig = to
        line(jv(orig))
        break
      }
      case 'Z':
        if (cur) {
          // close back onto the (jittered) start point
          if (orig !== origStart) line(jStart)
          cur.pts.pop()
          cur.closed = true
        }
        orig = origStart
        jcur = jStart
        break
    }
  }
  return polys
}

const polyD = (pts: Pt[]) => pts.map((p, i) => `${i ? 'L' : 'M'}${f2(p.x)} ${f2(p.y)}`).join('') + 'Z'

/**
 * A brush stroke along a polyline, as a filled shape: the width swells and thins along the way as the
 * pressure changes, and an open stroke tapers to a point at each end. A closed one is a ring (fill it
 * with the even-odd rule).
 */
export function brushStroke(pts: Pt[], closed: boolean, rng: () => number, base: number): string {
  const n = pts.length
  if (n < 2) return ''
  const noise = makeNoise(rng, Math.max(3, Math.round(n / 4)))
  const left: Pt[] = []
  const right: Pt[] = []
  for (let i = 0; i < n; i++) {
    const a = pts[closed ? (i - 1 + n) % n : Math.max(0, i - 1)]
    const b = pts[closed ? (i + 1) % n : Math.min(n - 1, i + 1)]
    const l = Math.hypot(b.x - a.x, b.y - a.y) || 1
    const nx = -(b.y - a.y) / l
    const ny = (b.x - a.x) / l
    const t = n > 1 ? i / (n - 1) : 0
    const taper = closed ? 1 : 0.18 + 0.82 * Math.min(1, t * 5, (1 - t) * 5) ** 0.7
    const w = (base * (0.5 + 1.0 * noise(t)) * taper) / 2
    left.push({ x: pts[i].x + nx * w, y: pts[i].y + ny * w })
    right.push({ x: pts[i].x - nx * w, y: pts[i].y - ny * w })
  }
  if (closed) return polyD(left) + polyD(right)
  return polyD([...left, ...right.reverse()])
}

/**
 * Redraw some line-art markup as brush ink. Closed shapes get a white (or, for roofs, optionally black)
 * body with a variable-width brush outline; open lines become tapered brush strokes; anything marked as
 * solid ink becomes an irregular black blob. `data-roof` marks roofs and `data-rl` the course lines on
 * them, which turn white when the roof is dark.
 */
function inked(body: string, seed: number, darkRoof: boolean): string {
  const rng = mulberry32(seed)
  return body.replace(/<path ([^>]*?)\/>/g, (_m, attrs: string) => {
    const d = /d="([^"]*)"/.exec(attrs)?.[1] ?? ''
    const solid = /fill="#000"/.test(attrs)
    const lineOnly = /fill="none"/.test(attrs)
    const roof = attrs.includes('data-roof')
    const roofLine = attrs.includes('data-rl')
    const sw = parseFloat(/stroke-width="([\d.]+)"/.exec(attrs)?.[1] ?? '')
    let out = ''
    for (const { pts, closed } of roughPolys(d, rng, 0.32)) {
      if (pts.length < 2) continue
      if (solid) {
        out += `<path d="${polyD(pts)}" fill="#000" stroke="none"/>`
      } else if (lineOnly || !closed) {
        const base = Number.isFinite(sw) ? (sw <= 0.5 ? 0.55 : sw * 1.2) : 0.9
        out += `<path d="${brushStroke(pts, false, rng, base)}" fill="${roofLine && darkRoof ? '#fff' : '#000'}" stroke="none"/>`
      } else {
        out +=
          `<path d="${polyD(pts)}" fill="${roof && darkRoof ? '#000' : '#fff'}" stroke="none"/>` +
          `<path d="${brushStroke(pts, true, rng, 0.9)}" fill="#000" fill-rule="evenodd" stroke="none"/>`
      }
    }
    return out
  })
}

const hashId = (id: string) => [...id].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7)

const DARK = 'fill="#000"'
const THIN = 'fill="none" stroke-width="0.35"'
const ROOF = 'data-roof="1"'
const RLINE = `${THIN} data-rl="1"`

/** An upright, front-on building drawn as brush ink the way an old map draws it, anchored at its base. */
const structure = (
  id: string, category: string, name: string, w: number, h: number, size: number, body: string, weight = 1, darkRoof = false,
): Sprite => ({
  id,
  name,
  category,
  markup: `<g>${inked(body, hashId(id), darkRoof)}</g>`,
  box: { w, h },
  anchor: { x: w / 2, y: h },
  size: size * SPRITE_SCALE,
  weight,
  rotates: false,
})

/** The outline of a battlemented block: `n` teeth `th` tall along the top edge, from x0 to x1. */
function crenels(x0: number, x1: number, yTop: number, yBottom: number, n: number, th: number): string {
  const tw = (x1 - x0) / (2 * n - 1)
  let d = `M${f1(x0)} ${yBottom}V${f1(yTop - th)}`
  for (let i = 0; i < n; i++) {
    const x = x0 + 2 * i * tw
    d += `H${f1(x + tw)}`
    if (i < n - 1) d += `V${f1(yTop)}H${f1(x + 2 * tw)}V${f1(yTop - th)}`
  }
  return d + `V${f1(yBottom)}Z`
}

/** Four windmill sails round a hub, each a spar with a lattice blade beside it. */
function sails(cx: number, cy: number, len: number): string {
  let d = ''
  for (const a of [40, 130, 220, 310]) {
    const r = (a * Math.PI) / 180
    const dx = Math.cos(r)
    const dy = Math.sin(r)
    const q = (t: number, o: number) => `${f1(cx + dx * t - dy * o)} ${f1(cy + dy * t + dx * o)}`
    d += `M${q(2, 0)}L${q(len, 0)}M${q(3, 0.2)}L${q(len, 0.2)}L${q(len, 3.4)}L${q(3, 3.4)}Z`
  }
  return d
}

/** A palisade of sharpened stakes of uneven height, some solid ink, with a gate flanked by two tall posts. */
function palisade(): string {
  const rng = mulberry32(31)
  let stakes = ''
  let solid = ''
  for (let x = 1; x < 58; x += 3.6) {
    if (x > 21 && x < 37) continue
    const top = 11 + rng() * 6
    const stake = `M${f1(x)} 38V${f1(top + 2)}L${f1(x + 1.8)} ${f1(top)}L${f1(x + 3.6)} ${f1(top + 2)}V38Z`
    if (rng() < 0.3) solid += stake
    else stakes += stake
  }
  return (
    `<path d="${stakes}"/><path d="${solid}" ${DARK}/><path d="M1 28H22M38 28H59" ${THIN}/>` +
    `<path d="M22.5 38V6L24.3 3L26.1 6V38ZM33.9 38V6L35.7 3L37.5 6V38Z"/><path d="M24.3 12H35.7" fill="none" stroke-width="0.9"/>` +
    `<path d="M26.1 38V19H33.9V38Z" ${DARK}/><path d="M30 12V1" fill="none" stroke-width="0.9"/><path d="M30 1L37 3L30 5Z" ${DARK}/>`
  )
}

const PLACEHOLDERS: Sprite[] = [
  tree('conifer-1', 'trees/conifer', handConifer(11, 20, 44, 4), 20, 44, 12, 3),
  tree('conifer-2', 'trees/conifer', handConifer(23, 18, 36, 3), 18, 36, 10, 3),
  tree('conifer-3', 'trees/conifer', handConifer(37, 22, 52, 5), 22, 52, 15, 1),
  tree('conifer-4', 'trees/conifer', handConifer(51, 19, 46, 4), 19, 46, 13, 2),
  tree('conifer-5', 'trees/conifer', handConifer(67, 17, 34, 3), 17, 34, 9, 2),
  tree('decid-1', 'trees/deciduous', handDecid(5, 28, 36), 28, 36, 9, 2),
  tree('decid-2', 'trees/deciduous', handDecid(9, 30, 38), 30, 38, 10, 2),
  tree('decid-3', 'trees/deciduous', handDecid(14, 26, 34), 26, 34, 8, 2),
  tree('decid-4', 'trees/deciduous', handDecid(21, 32, 40), 32, 40, 11, 1),
  tuft('tuft-1', 'M6 8Q5 4 2 1M6 8Q6 4 6 0M6 8Q7 4 10 2', 2),
  tuft('tuft-2', 'M6 8Q4 5 1 3M6 8Q5 3 4 0M6 8Q7 3 8 1M6 8Q8 5 11 4', 1),
  structure(
    'house-1', 'buildings', 'Cottage', 30, 28, 9,
    `<path d="M21 10V3.5H24.5V11" ${DARK}/><path d="M4 28V14H26V28Z"/><path d="M21.5 14.5Q23 21 21.8 28H26V14Z" ${DARK}/>` +
      `<path d="M1 15L15 3L29 15Z" ${ROOF}/><path d="M7 12H23M9 9.5H21M11 7H19" ${RLINE}/>` +
      `<path d="M12 28V21Q14 18.5 16 21V28Z" ${DARK}/><path d="M6.5 18H9.5V21H6.5Z" ${DARK}/>`,
    4, true,
  ),
  structure(
    'house-2', 'buildings', 'Barn', 44, 24, 8,
    `<path d="M3 24V13H41V24Z"/><path d="M36.5 13.5Q38 19 36.8 24H41V13Z" ${DARK}/>` +
      `<path d="M0 14L10 3H34L44 14Z" ${ROOF}/><path d="M4 12H40M7 9H37M9.5 6H34.5" ${RLINE}/>` +
      `<path d="M18 24V16H26V24Z"/><path d="M18 16L26 24M26 16L18 24" ${THIN}/><path d="M7 17H10V20H7Z" ${DARK}/>`,
    2, false,
  ),
  structure(
    'house-3', 'buildings', 'Timber house', 26, 38, 12,
    `<path d="M3 38V22H23V38Z"/><path d="M19 22.5Q20.5 30 19.2 38H23V22Z" ${DARK}/><path d="M1 22V12H25V22Z"/>` +
      `<path d="M21 12.5Q22.5 17 21.2 22H25V12Z" ${DARK}/><path d="M0 13L13 0L26 13Z" ${ROOF}/>` +
      `<path d="M4 10H22M6.5 7H19.5M9 4H17" ${RLINE}/><path d="M13 12V22M1 17H25M13 22V38M3 30H23M1 12L13 22" ${THIN}/>` +
      `<path d="M10.5 38V31Q13 28 15.5 31V38Z" ${DARK}/><path d="M4.5 14H8V17H4.5Z" ${DARK}/>`,
    3, true,
  ),
  structure(
    'hut-1', 'buildings', 'Thatched hut', 24, 24, 7,
    `<path d="M4 24V14H20V24Z"/><path d="M16.5 14.5Q17.8 19 16.6 24H20V14Z" ${DARK}/>` +
      `<path d="M0.5 15L12 1.5L23.5 15Q20.5 17 18 15Q15 17 12 15Q9 17 6 15Q3.5 17 0.5 15Z" ${ROOF}/>` +
      `<path d="M12 3V14M8.5 6.5L7 14M15.5 6.5L17 14" ${RLINE}/><path d="M9 24V19Q11 16.5 13 19V24Z" ${DARK}/>`,
    2, false,
  ),
  structure(
    'church-1', 'buildings', 'Church', 44, 48, 15,
    `<path d="M2 48V30H28V48Z"/><path d="M23.5 30.5Q25 39 23.6 48H28V30Z" ${DARK}/><path d="M0 31L8 22H22L30 31Z" ${ROOF}/>` +
      `<path d="M4 29H26M8 26H22" ${RLINE}/><path d="M28 48V16H42V48Z"/><path d="M38 16.5Q39.5 32 38 48H42V16Z" ${DARK}/>` +
      `<path d="M27 17L35 3L43 17Z" ${ROOF}/><path d="M35 3V0.3M33.8 1.5H36.2" fill="none" stroke-width="0.9"/>` +
      `<path d="M35 6V16M31 11L30.5 16M39 11L39.5 16" ${RLINE}/><path d="M32.5 30V24Q35 20.5 37.5 24V30Z" ${DARK}/>` +
      `<path d="M11 48V40Q14 35.5 17 40V48Z" ${DARK}/><path d="M5 34H7.5V38H5Z" ${DARK}/>`,
    0.35, true,
  ),
  structure(
    'mill-1', 'buildings', 'Windmill', 36, 46, 14,
    `<path d="M9 46L12 20H24L27 46Z"/><path d="M21 20.5Q22.5 33 24.6 46H27L24 20Z" ${DARK}/><path d="M11 20Q18 9 25 20Z" ${ROOF}/>` +
      `<path d="M15 46V39Q18 35 21 39V46Z" ${DARK}/><path d="M16.5 28H19.5V32H16.5Z" ${DARK}/>` +
      `<path d="${sails(18, 15, 14)}"/><circle cx="18" cy="15" r="1.2" ${DARK}/>`,
    0.4, false,
  ),
  structure(
    'tent-1', 'outposts', 'Pavilion tent', 32, 32, 9,
    `<path d="M3 32L4.5 19.5H27.5L29 32Z"/><path d="M23.5 20Q25 26 24.2 32H29L27.5 19.5Z" ${DARK}/>` +
      `<path d="M1 19L16 6L31 19Q28 21 25 19Q22 21 19 19Q16 21 13 19Q10 21 7 19Q4 21 1 19Z" ${ROOF}/>` +
      `<path d="M16 8L10 18M16 8V18M16 8L22 18" ${RLINE}/><path d="M13 32L16 23L19 32Z" ${DARK}/>` +
      `<path d="M16 6V0.5" fill="none" stroke-width="0.9"/><path d="M16 0.5L24 2.5L16 4.5Z" ${DARK}/>`,
    1, false,
  ),
  structure(
    'fort-1', 'outposts', 'Castle', 64, 50, 17,
    `<path d="${crenels(23, 41, 8, 30, 3, 2.4)}"/><path d="${crenels(9, 55, 27, 50, 6, 2.2)}"/>` +
      `<path d="${crenels(0, 17, 16, 50, 3, 2.2)}"/><path d="${crenels(47, 64, 16, 50, 3, 2.2)}"/>` +
      `<path d="M12.5 16.5Q14 33 12.2 50H17V16Z" ${DARK}/><path d="M59.5 16.5Q61 33 59.2 50H64V16Z" ${DARK}/>` +
      `<path d="M37 8.5Q38.6 20 37 30H41V8Z" ${DARK}/>` +
      `<path d="M11 32H19M34 32H44M46 40H52M12 42H18M38 42H46M3 30H9M3 40H8" ${THIN}/>` +
      `<path d="M26 50V38Q32 30 38 38V50Z" ${DARK}/><path d="M5 22V28M12 22V28M52 22V28M59 22V28" fill="none" stroke-width="0.9"/>` +
      `<path d="M30 15H34V21H30Z" ${DARK}/><path d="M32 5.6V0.5" fill="none" stroke-width="0.9"/><path d="M32 0.5L38 2.3L32 4.1Z" ${DARK}/>`,
    1, false,
  ),
  structure(
    'bunker-1', 'outposts', 'Watchtower', 26, 48, 15,
    `<path d="M5 48L8 26M21 48L18 26M6.5 44L19.5 32M19.5 44L6.5 32" fill="none" stroke-width="0.9"/>` +
      `<path d="M3 26H23V22H3Z"/><path d="M5 22V13H21V22Z"/><path d="M17.5 13.5Q19 18 17.5 22H21V13Z" ${DARK}/>` +
      `<path d="M2 14L13 5L24 14Z" ${ROOF}/><path d="M11 15.5H15V19.5H11Z" ${DARK}/>` +
      `<path d="M13 5V0.5" fill="none" stroke-width="0.9"/><path d="M13 0.5L19 2L13 3.5Z" ${DARK}/>`,
    1, true,
  ),
  structure('fort-2', 'outposts', 'Palisade fort', 60, 38, 10, palisade()),
]

// --- registry --------------------------------------------------------------------------------

let external: Sprite[] = []
const inkCache = new Map<string, Sprite>()
let byCategory = new Map<string, Sprite[]>()
let byId = new Map<string, Sprite>()
let version = 0
const listeners = new Set<() => void>()

function rebuild() {
  inkCache.clear()
  byCategory = new Map()
  byId = new Map()
  // a category the external manifest provides replaces the placeholders for that category
  const overridden = new Set(external.map((s) => s.category))
  for (const s of [...PLACEHOLDERS.filter((p) => !overridden.has(p.category)), ...external]) {
    byId.set(s.id, s)
    byCategory.set(s.category, [...(byCategory.get(s.category) ?? []), s])
  }
  version++
  listeners.forEach((fn) => fn())
}
rebuild()

export const spriteVersion = () => version
export const spritesIn = (category: string): Sprite[] => byCategory.get(category) ?? []
/** The solid-black version of a tree, as its own sprite so it can be defined and referenced separately. */
export function inkVariant(s: Sprite): Sprite | undefined {
  if (!s.ink) return undefined
  const id = `${s.id}-ink`
  let v = inkCache.get(id)
  if (!v) {
    v = { ...s, id, markup: s.ink, ink: undefined }
    inkCache.set(id, v)
  }
  return v
}

export function getSprite(id: string): Sprite | undefined {
  const direct = byId.get(id)
  if (direct) return direct
  const base = id.endsWith('-ink') ? byId.get(id.slice(0, -4)) : undefined
  return base ? inkVariant(base) : undefined
}
export const allSprites = (): Sprite[] => [...byId.values()]
export function onSpritesChanged(fn: () => void) {
  listeners.add(fn)
  return () => void listeners.delete(fn)
}

/** Weighted random pick; `r` is a uniform number in [0, 1). */
export function pickSprite(list: Sprite[], r: number): Sprite | undefined {
  const total = list.reduce((sum, s) => sum + s.weight, 0)
  let t = r * total
  for (const s of list) {
    t -= s.weight
    if (t < 0) return s
  }
  return list[list.length - 1]
}

// --- external assets ---------------------------------------------------------------------------

interface ManifestEntry {
  id: string
  category: string
  file: string
  name?: string
  anchor?: Pt
  size?: number
  weight?: number
  rotates?: boolean
  /** optional solid-black version of a tree; otherwise white fills are turned black automatically */
  inkFile?: string
}

/** Parse an SVG file into sprite markup, dropping anything that could run script. */
function parseSvg(text: string): { markup: string; box: { w: number; h: number } } | null {
  const doc = new DOMParser().parseFromString(text, 'image/svg+xml')
  const root = doc.documentElement
  if (root.nodeName !== 'svg' || doc.querySelector('parsererror')) return null
  doc.querySelectorAll('script, foreignObject').forEach((el) => el.remove())
  doc.querySelectorAll('*').forEach((el) => {
    for (const attr of Array.from(el.attributes)) {
      if (attr.name.toLowerCase().startsWith('on') || /^\s*javascript:/i.test(attr.value)) el.removeAttribute(attr.name)
    }
  })
  const vb = root.getAttribute('viewBox')?.trim().split(/[\s,]+/).map(Number)
  const w = vb && vb.length === 4 ? vb[2] : parseFloat(root.getAttribute('width') ?? '')
  const h = vb && vb.length === 4 ? vb[3] : parseFloat(root.getAttribute('height') ?? '')
  if (!(w > 0) || !(h > 0)) return null
  const ser = new XMLSerializer()
  let markup = Array.from(root.childNodes).map((n) => ser.serializeToString(n)).join('')
  // sprites authored with a non-zero viewBox origin are shifted so their box starts at 0,0
  if (vb && (vb[0] !== 0 || vb[1] !== 0)) markup = `<g transform="translate(${-vb[0]} ${-vb[1]})">${markup}</g>`
  return { markup, box: { w, h } }
}

/** Turn white fills black so a tree becomes a solid silhouette. Used when no `inkFile` is supplied. */
function deriveInk(markup: string): string {
  return markup
    .replace(/fill="(?:#fff(?:fff)?|white)"/gi, 'fill="#000"')
    .replace(/fill:\s*(?:#fff(?:fff)?|white)/gi, 'fill:#000')
}

let lastSignature = ''

/**
 * Load `assets/assets.json` and the SVG files it lists. Returns quietly when there is no manifest,
 * so the placeholders stay in place. Calling it again only rebuilds if something changed.
 */
export async function loadExternalAssets(): Promise<void> {
  const base = import.meta.env.BASE_URL
  try {
    const res = await fetch(`${base}assets/assets.json`, { cache: 'no-store' })
    if (!res.ok) return
    const manifest = (await res.json()) as { sprites?: ManifestEntry[] }
    const entries = manifest.sprites ?? []
    const files = await Promise.all(
      entries.map(async (e) => {
        try {
          const r = await fetch(`${base}assets/${e.file}`, { cache: 'no-store' })
          return r.ok ? await r.text() : ''
        } catch {
          return ''
        }
      }),
    )
    const inkFiles = await Promise.all(
      entries.map(async (e) => {
        if (!e.inkFile) return ''
        try {
          const r = await fetch(`${base}assets/${e.inkFile}`, { cache: 'no-store' })
          return r.ok ? await r.text() : ''
        } catch {
          return ''
        }
      }),
    )
    const signature = JSON.stringify(entries) + files.join('\u0000') + inkFiles.join('\u0000')
    if (signature === lastSignature) return
    lastSignature = signature

    const next: Sprite[] = []
    entries.forEach((e, i) => {
      const parsed = files[i] ? parseSvg(files[i]) : null
      if (!parsed || !e.id || !e.category) {
        console.warn(`Sprite "${e.id ?? e.file}" skipped: missing, empty or invalid SVG`)
        return
      }
      next.push({
        id: e.id,
        name: e.name ?? e.id,
        category: e.category,
        markup: parsed.markup,
        box: parsed.box,
        anchor: e.anchor ?? { x: parsed.box.w / 2, y: parsed.box.h },
        size: e.size ?? 8 * SPRITE_SCALE,
        weight: e.weight ?? 1,
        rotates: e.rotates ?? (e.category === 'buildings' || e.category === 'outposts'),
        ink: e.category.startsWith('trees/') ? ((inkFiles[i] && parseSvg(inkFiles[i])?.markup) || deriveInk(parsed.markup)) : undefined,
        external: true,
      })
    })
    external = next
    rebuild()
  } catch (err) {
    console.warn('Could not load assets manifest', err)
  }
}

/** In development, re-read the asset folder every couple of seconds so edited art shows up live. */
export function startAssetHotReload() {
  void loadExternalAssets()
  if (import.meta.env.DEV) setInterval(() => void loadExternalAssets(), 2000)
}
