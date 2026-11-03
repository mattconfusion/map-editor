import type { ArrowObject, CompassObject, Pt, ScaleBarObject } from '../model/types'
import { REAL_UNIT_M } from '../model/units'
import { brushStroke } from '../assets/sprites'
import { mulberry32 } from '../util/prng'
import { wobbleOf } from '../model/wobble'
import { flatten, ribbon } from './geometry'
import { blobPath, cumLen, makeNoise, pointAt, slice } from './noise'
import { grey } from './tone'
import { FONT_STACKS, esc } from './text'

const n2 = (v: number) => Math.round(v * 100) / 100
const polyD = (pts: Pt[]) => pts.map((p, i) => `${i ? 'L' : 'M'}${n2(p.x)} ${n2(p.y)}`).join('') + 'Z'
const jit = (rng: () => number, a: number) => (rng() - 0.5) * 2 * a

/** A path that wanders a little off its control line, like a pen line: a slow drift plus a finer tremble. */
function wobbled(path: Pt[], smooth: boolean, rng: () => number, u: number, amp: number): Pt[] {
  const samples = flatten(path, smooth, Math.max(1.5 * u, 2))
  const m = samples.length
  let total = 0
  for (let i = 1; i < m; i++) total += Math.hypot(samples[i].p.x - samples[i - 1].p.x, samples[i].p.y - samples[i - 1].p.y)
  const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))
  const slow = makeNoise(rng, clamp(Math.round(total / (30 * u)), 2, 200))
  const fine = makeNoise(rng, clamp(Math.round(total / (10 * u)), 2, 500))
  const off = (i: number) => (slow(i / Math.max(1, m - 1)) - 0.5) * 1.4 * amp + (fine(i / Math.max(1, m - 1)) - 0.5) * 0.6 * amp
  return ribbon(samples, off).left.map((b) => b.p)
}

const dir = (a: Pt, b: Pt): Pt => {
  const l = Math.hypot(b.x - a.x, b.y - a.y) || 1
  return { x: (b.x - a.x) / l, y: (b.y - a.y) / l }
}

/** A vertex knocked a little off its true place, so ink shapes are never quite geometric. */
const shake = (p: Pt, rng: () => number, a: number): Pt => ({ x: p.x + jit(rng, a), y: p.y + jit(rng, a) })

/** Ramer–Douglas–Peucker: drop points that lie within `tol` of the line between their neighbours. */
function simplify(pts: Pt[], tol: number): Pt[] {
  if (pts.length < 3) return pts
  const a = pts[0]
  const b = pts[pts.length - 1]
  const dx = b.x - a.x
  const dy = b.y - a.y
  const len = Math.hypot(dx, dy) || 1
  let far = 0
  let at = 0
  for (let i = 1; i < pts.length - 1; i++) {
    const d = Math.abs((pts[i].x - a.x) * dy - (pts[i].y - a.y) * dx) / len
    if (d > far) {
      far = d
      at = i
    }
  }
  if (far <= tol) return [a, b]
  return [...simplify(pts.slice(0, at + 1), tol).slice(0, -1), ...simplify(pts.slice(at), tol)]
}

// --- arrows ----------------------------------------------------------------------------------

/**
 * An arrow, drawn cleanly rather than by hand: constant-width lines, true dashes and dots, and crisp
 * heads. A line arrow is a shaft (solid, dashed or dotted) with an open or filled head at the end, and
 * at the start too when double-headed. A block arrow is a wide tactical shape with a white or black
 * body. Curves come from the path through the nodes. Optional text runs along the shaft.
 */
export function arrowMarkup(o: ArrowObject, u: number): string {
  if (o.points.length < 2) return ''
  // Clean unless a wobble is asked for. A clean path keeps only the points the shape needs: a straight arrow
  // is two, a curve a few dozen.
  const wob = wobbleOf(o)
  const flat = wob ? wobbled(o.points, o.smooth, mulberry32(o.seed), u, 0.5 * u * wob) : flatten(o.points, o.smooth, Math.max(1.5 * u, 2)).map((s) => s.p)
  const pts = simplify(flat, 0.15)
  const cum = cumLen(pts)
  const total = cum[cum.length - 1]
  if (total < 4 * u) return ''
  const w = o.width * u
  const end = pts[pts.length - 1]
  const start = pts[0]
  const d = (ps: Pt[]) => ps.map((p, i) => `${i ? 'L' : 'M'}${n2(p.x)} ${n2(p.y)}`).join('')

  if (o.kind === 'block') {
    const bodyHalf = (o.bodyWidth * u) / 2
    const headLen = Math.min(o.headSize * u * 1.4, total * 0.5)
    const headHalf = bodyHalf * 1.9
    const neckD = total - headLen
    const body = slice(pts, cum, 0, neckD)
    const left: Pt[] = []
    const right: Pt[] = []
    body.forEach((p, i) => {
      const a = body[Math.max(0, i - 1)]
      const b = body[Math.min(body.length - 1, i + 1)]
      const t = dir(a, b)
      left.push({ x: p.x - t.y * bodyHalf, y: p.y + t.x * bodyHalf })
      right.push({ x: p.x + t.y * bodyHalf, y: p.y - t.x * bodyHalf })
    })
    const neck = pointAt(pts, cum, neckD)
    const t = dir(neck, end)
    const outline = [...left, { x: neck.x - t.y * headHalf, y: neck.y + t.x * headHalf }, end, { x: neck.x + t.y * headHalf, y: neck.y - t.x * headHalf }, ...right.reverse()]
    return (
      `<path d="${d(outline)}Z" fill="${o.tone !== undefined ? grey(o.tone) : o.fill === 'black' ? '#000' : '#fff'}" stroke="#000" stroke-width="${n2(0.9 * u)}" stroke-linejoin="miter" stroke-miterlimit="6"/>` +
      arrowText(o, pts, u)
    )
  }

  const headLen = Math.min(o.headSize * u, total * 0.4)
  const trimStart = o.double ? headLen * 0.8 : 0
  const trimEnd = headLen * 0.8
  const shaft = slice(pts, cum, trimStart, total - trimEnd)
  const dash =
    o.shaft === 'dashed'
      ? ` stroke-dasharray="${n2(5 * u)} ${n2(3 * u)}"`
      : o.shaft === 'dotted'
        ? ` stroke-dasharray="0 ${n2(2.8 * u)}" stroke-linecap="round"`
        : ''
  const lineW = o.shaft === 'dotted' ? w * 1.5 : w
  let out = `<path d="${d(shaft)}" fill="none" stroke="#000" stroke-width="${n2(lineW)}" stroke-linejoin="round"${dash}/>`
  const head = (tip: Pt, towards: Pt) => {
    const t = dir(towards, tip)
    const back = { x: tip.x - t.x * headLen, y: tip.y - t.y * headLen }
    const half = headLen * 0.5
    const L = { x: back.x - t.y * half, y: back.y + t.x * half }
    const R = { x: back.x + t.y * half, y: back.y - t.x * half }
    out +=
      o.head === 'open'
        ? `<path d="${d([L, tip, R])}" fill="none" stroke="#000" stroke-width="${n2(w)}" stroke-linejoin="miter" stroke-miterlimit="6"/>`
        : `<path d="${d([tip, L, R])}Z" fill="#000" stroke="#000" stroke-width="${n2(w * 0.4)}" stroke-linejoin="miter" stroke-miterlimit="6"/>`
  }
  head(end, pointAt(pts, cum, total - headLen))
  if (o.double) head(start, pointAt(pts, cum, headLen))
  return out + arrowText(o, pts, u)
}

function arrowText(o: ArrowObject, pts: Pt[], u: number): string {
  if (!o.text.trim()) return ''
  const path = pts[pts.length - 1].x < pts[0].x ? [...pts].reverse() : pts
  const fs = 4.5 * u
  const id = `arw-${o.id}`
  return (
    `<defs><path id="${id}" d="${path.map((p, i) => `${i ? 'L' : 'M'}${n2(p.x)} ${n2(p.y)}`).join('')}" fill="none"/></defs>` +
    `<text font-family="${FONT_STACKS.old}" font-size="${n2(fs)}" font-style="italic" fill="#000" stroke="#fff" stroke-width="${n2(fs * 0.28)}" ` +
    `stroke-linejoin="round" paint-order="stroke fill" dy="${n2(-(o.kind === 'block' ? (o.bodyWidth * u) / 2 + 0.6 * u : o.width * u + 1.2 * u))}">` +
    `<textPath href="#${id}" startOffset="50%" text-anchor="middle">${esc(o.text)}</textPath></text>`
  )
}

// --- compass ---------------------------------------------------------------------------------

/**
 * A north arrow (a heavy inked head, a spine and a cross-line) or an eight-point compass rose with
 * each point half black and half white. North is up unless the object is rotated.
 */
export function compassMarkup(o: CompassObject, u: number): string {
  const c = o.points[0]
  if (!c) return ''
  const rng = mulberry32(o.seed)
  const wob = wobbleOf(o)
  const S = o.size * u
  const R = S / 2
  const at = (x: number, y: number): Pt => ({ x: c.x + x, y: c.y + y })
  let white = ''
  let ink = ''
  let black = ''
  const top = -R

  if (o.style === 'arrow') {
    const head = [at(0, top), at(-S * 0.13, top + S * 0.36), at(0, top + S * 0.28), at(S * 0.13, top + S * 0.36)].map((p) => shake(p, rng, 0.25 * u * wob))
    black += polyD(head)
    const spine = [at(0, top + S * 0.32), at(jit(rng, 0.2 * u * wob), 0), at(jit(rng, 0.2 * u * wob), R * 0.6), at(0, R)]
    ink += brushStroke(spine, false, rng, 0.9 * u)
    const y = R * 0.45
    ink += brushStroke([at(-S * 0.22, y), at(0, y + jit(rng, 0.3 * u * wob)), at(S * 0.22, y)], false, rng, 0.8 * u)
  } else {
    const deg = Math.PI / 180
    // short points first so the long ones sit on top
    for (const long of [false, true]) {
      for (let k = 0; k < 8; k++) {
        if ((k % 2 === 0) !== long) continue
        const a = (-90 + k * 45) * deg
        const r = long ? R : R * 0.56
        const r0 = long ? R * 0.2 : R * 0.16
        const tip = shake(at(Math.cos(a) * r, Math.sin(a) * r), rng, 0.2 * u * wob)
        const bl = at(Math.cos(a - 22.5 * deg) * r0, Math.sin(a - 22.5 * deg) * r0)
        const br = at(Math.cos(a + 22.5 * deg) * r0, Math.sin(a + 22.5 * deg) * r0)
        const centre = at(0, 0)
        const lt = [tip, centre, bl].map((p) => shake(p, rng, 0.12 * u * wob))
        const rt = [tip, br, centre].map((p) => shake(p, rng, 0.12 * u * wob))
        white += polyD(lt)
        black += polyD(rt)
        ink += brushStroke(lt, true, rng, 0.7 * u) + brushStroke(rt, true, rng, 0.7 * u)
      }
    }
  }
  const fs = S * 0.3
  const label = `<text x="${n2(c.x)}" y="${n2(c.y + top - fs * 0.35)}" text-anchor="middle" font-family="${FONT_STACKS.old}" font-size="${n2(fs)}" font-style="italic" fill="#000" stroke="#fff" stroke-width="${n2(fs * 0.25)}" stroke-linejoin="round" paint-order="stroke fill">N</text>`
  return (
    (o.tone === undefined ? '' : `<path d="${blobPath(c.x, c.y, S * 0.62, S * 0.62, o.seed ^ 0x7c3, 0.05 * wob)}" fill="${grey(o.tone)}" stroke="none"/>`) +
    `<g transform="rotate(${n2(o.rotation)} ${n2(c.x)} ${n2(c.y)})">` +
    `<path d="${white}" fill="#fff" stroke="none"/><path d="${black}" fill="#000" stroke="none"/><path d="${ink}" fill="#000" fill-rule="evenodd" stroke="none"/>${label}</g>`
  )
}

// --- scale bar -------------------------------------------------------------------------------

const fmt = (v: number) => String(Number(v.toFixed(2)))

/**
 * A scale bar of alternating black and white blocks with a number at each division and the unit at the
 * end. Its length comes from the map scale; without one it draws nothing.
 */
export function scaleBarMarkup(o: ScaleBarObject, u: number, metersPerPx: number | null): string {
  const c = o.points[0]
  if (!c || !metersPerPx) return ''
  const segPx = (o.segmentValue * REAL_UNIT_M[o.unit]) / metersPerPx
  if (!(segPx > 2) || o.segments < 1) return ''
  const rng = mulberry32(o.seed)
  const wob = wobbleOf(o)
  const h = o.height * u
  const fs = o.fontSize * u
  const x = (i: number) => c.x + i * segPx
  let blocks = ''
  let ink = ''
  for (let i = 0; i < o.segments; i++) {
    const quad = [{ x: x(i), y: c.y - h }, { x: x(i + 1), y: c.y - h }, { x: x(i + 1), y: c.y }, { x: x(i), y: c.y }]
    if (i % 2 === 0) blocks += polyD(quad.map((p) => shake(p, rng, 0.15 * u * wob)))
  }
  // a panel of tone behind the bar and its numbers
  const panel =
    o.tone === undefined
      ? ''
      : `<path d="${polyD([
          { x: x(0) - 3 * u, y: c.y - h - 2 * u },
          { x: x(o.segments) + fs * 3.2, y: c.y - h - 2 * u },
          { x: x(o.segments) + fs * 3.2, y: c.y + fs * 2.3 },
          { x: x(0) - 3 * u, y: c.y + fs * 2.3 },
        ].map((p) => shake(p, rng, 0.2 * u * wob)))}" fill="${grey(o.tone)}" stroke="none"/>`
  const ring = [{ x: x(0), y: c.y - h }, { x: x(o.segments), y: c.y - h }, { x: x(o.segments), y: c.y }, { x: x(0), y: c.y }].map((p) => shake(p, rng, 0.2 * u * wob))
  ink += brushStroke(ring, true, rng, 0.5 * u)
  for (let i = 1; i < o.segments; i++) ink += brushStroke([{ x: x(i), y: c.y - h }, { x: x(i) + jit(rng, 0.15 * u * wob), y: c.y }], false, rng, 0.4 * u)
  const label = (i: number, text: string) =>
    `<text x="${n2(x(i))}" y="${n2(c.y + fs * 1.3)}" text-anchor="middle" font-family="${FONT_STACKS.old}" font-size="${n2(fs)}" fill="#000" stroke="#fff" stroke-width="${n2(fs * 0.25)}" stroke-linejoin="round" paint-order="stroke fill">${esc(text)}</text>`
  let text = ''
  for (let i = 0; i <= o.segments; i++) text += label(i, i === o.segments ? `${fmt(i * o.segmentValue)} ${o.unit}` : fmt(i * o.segmentValue))
  return `${panel}<path d="${polyD(ring)}" fill="#fff" stroke="none"/><path d="${blocks}" fill="#000" stroke="none"/><path d="${ink}" fill="#000" fill-rule="evenodd" stroke="none"/>${text}`
}
