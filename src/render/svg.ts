import type { MapObject, Project, Pt, Rect } from '../model/types'
import { boundaries, canvasPx, letters } from '../model/project'
import { extendEnd, flatten, ribbon, ribbonD } from './geometry'
import type { BankPoint, Sample } from './geometry'
import { mulberry32 } from '../util/prng'
import { hillFill, hillMarkup } from './hachure'
import { scatterFill, scatterMarkup, spriteDefs, stampMarkup } from './scatter'
import { bridgeMarkup } from './bridge'
import { labelMarkup } from './text'
import { arrowMarkup, compassMarkup, scaleBarMarkup } from './annotation'
import { gridMarkup } from './refgrid'
import { metersPerPx } from '../model/units'
import { fontFaceCss } from './fonts'
import { grey } from './tone'
import { lineGeometry } from './linegeo'
import type { SpriteCollector } from './scatter'
import { cumLen, makeNoise, onIntervals, pointAt, slice } from './noise'

export interface RenderOptions {
  /** editor shows non-printing guides in a tint; export is strictly black and white */
  mode: 'editor' | 'export'
  sectionLines: boolean
  sectionLabels: boolean
  frame: boolean
  /** the fine reference grid, when the project has one (default on) */
  grid?: boolean
}

export const GUIDE_COLOR = '#5b7cfa'

export { DEFAULT_BANK, LINE_PRESETS, resolveLine } from './linestyle'
import { DEFAULT_BANK, resolveLine } from './linestyle'

const n = (v: number) => Math.round(v * 100) / 100

function dashAttr(dash: number, gap: number, u: number) {
  return dash > 0 ? ` stroke-dasharray="${n(dash * u)} ${n(gap * u)}"` : ''
}

const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y)

/** Seeded dots scattered outwards from one bank, denser close to the water. */
function bankStipple(bank: BankPoint[], rng: () => number, u: number, lw: number, band: number, density: number): string[] {
  const dots: string[] = []
  const spacing = (2.4 * u) / Math.max(0.1, density)
  let acc = 0
  for (let i = 1; i < bank.length; i++) {
    acc += dist(bank[i - 1].p, bank[i].p)
    if (acc < spacing) continue
    acc = 0
    for (let t = 0; t < 2; t++) {
      if (rng() > density) continue
      const d = lw + 1.2 * u + rng() ** 2 * band * u
      const along = (rng() - 0.5) * spacing
      const { p, n: nn } = bank[i]
      const x = p.x + nn.x * d - nn.y * along
      const y = p.y + nn.y * d + nn.x * along
      dots.push(`<circle cx="${n(x)}" cy="${n(y)}" r="${n(0.45 * u)}" fill="#000"/>`)
    }
  }
  return dots
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

/**
 * Hand-drawn lines. Each edge of a road or river is its own wobbling outline, so the visible line
 * weight varies along its length, and the whole centreline drifts a little. All of it is seeded.
 *
 * Double-line features are a black casing polygon with a narrower white core polygon on top. Within
 * a layer every casing (and bank stipple) is drawn first, then every core, then single lines,
 * ripples and flow marks, so crossing and merging roads and rivers form one clean junction.
 * Hill hachures go first so roads and rivers in the same layer sit on top of them.
 */
function renderLayerObjects(objects: MapObject[], u: number, reach: number, ctx: SpriteCollector): string {
  const terrain: string[] = []
  const under: string[] = []
  const cores: string[] = []
  const over: string[] = []
  const bridges: string[] = []
  const notes: string[] = []
  for (const o of objects) {
    // scatters and stamps sit with the terrain, under roads and rivers of the same layer
    if (o.type === 'Stamp') {
      terrain.push(stampMarkup(o, u, ctx))
      continue
    }
    if (o.type === 'Scatter') {
      terrain.push(scatterFill(o, u) + scatterMarkup(o, u, ctx))
      continue
    }
    // bridges go last, over the roads and rivers they cross
    if (o.type === 'Bridge') {
      bridges.push(bridgeMarkup(o, u))
      continue
    }
    // annotation sits above everything else in its layer
    if (o.type === 'Label') {
      notes.push(labelMarkup(o, u))
      continue
    }
    if (o.type === 'Arrow') {
      notes.push(arrowMarkup(o, u))
      continue
    }
    if (o.type === 'Compass') {
      notes.push(compassMarkup(o, u))
      continue
    }
    if (o.type === 'ScaleBar') {
      notes.push(scaleBarMarkup(o, u, ctx.metersPerPx))
      continue
    }
    if (o.points.length < 2) continue
    if (o.type === 'Hill') {
      terrain.push(hillFill(o, u) + hillMarkup(o, u))
      continue
    }
    const r = resolveLine(o)
    const k = o.widthScale
    const rng = mulberry32((o.seed ^ 0x5bd1e995) >>> 0)
    const wob = r.wobble
    const first = o.points[0]
    const last = o.points[o.points.length - 1]

    const samples = flatten(o.points, o.smooth, Math.max(1.5 * u, 2))
    // a run-off to the edge of the map is added as many short steps, so it wobbles like the rest of the line
    const step = Math.max(1.5 * u, 2)
    // only the stretch that is inside the canvas needs the detail; past the edge one far point will do
    const inside = (q: Pt) => q.x > -4 * u && q.y > -4 * u && q.x < ctx.canvas.w + 4 * u && q.y < ctx.canvas.h + 4 * u
    const runOff = (from: Sample, to: Pt): Sample[] => {
      const n = Math.max(1, Math.ceil(dist(from.p, to) / step))
      const out: Sample[] = []
      for (let k = 1; k <= n; k++) {
        const p = { x: from.p.x + ((to.x - from.p.x) * k) / n, y: from.p.y + ((to.y - from.p.y) * k) / n }
        if (!inside(p)) {
          out.push({ ...from, p: to })
          break
        }
        out.push({ ...from, p })
      }
      return out
    }
    if (o.endCap === 'edge') samples.push(...runOff(samples[samples.length - 1], extendEnd(o.points, false, reach)))
    if (o.startCap === 'edge') samples.unshift(...runOff(samples[0], extendEnd(o.points, true, reach)).reverse())
    const m = samples.length
    let total = 0
    for (let i = 1; i < m; i++) total += dist(samples[i - 1].p, samples[i].p)
    const x = (i: number) => i / Math.max(1, m - 1)
    const sharedKnots = clamp(Math.round(total / (40 * u)), 2, 300)
    const edgeKnots = clamp(Math.round(total / (18 * u)), 2, 400)
    const centreNoise = makeNoise(rng, sharedKnots)
    const swing = (i: number, amp: number) => (centreNoise(x(i)) - 0.5) * 2 * amp

    if (r.kind === 'single') {
      const fine = makeNoise(rng, edgeKnots)
      const shift = (i: number) => swing(i, 0.7 * u * wob) + (fine(x(i)) - 0.5) * 2 * 0.25 * u * wob
      const pts = ribbon(samples, shift).left.map((b) => b.p)
      const cum = cumLen(pts)
      const len = cum[cum.length - 1]
      const lw = r.lw * u * k
      const round = r.round || o.startCap === 'round' || o.endCap === 'round'
      const widths = [0.85, 1, 1.2]
      const buckets: string[][] = [[], [], []]
      const pick = () => Math.min(2, Math.floor(rng() * 3))
      if (r.dash <= 0.5) {
        // dotted: irregular spacing, dots of slightly different sizes
        for (let d = rng() * r.dashGap * u * k; d < len; d += r.dashGap * u * k * (0.65 + 0.8 * rng())) {
          const p = pointAt(pts, cum, d)
          buckets[pick()].push(`M${n(p.x)} ${n(p.y)}h0`)
        }
      } else {
        const dash = r.dash * u * k
        const gap = r.dashGap * u * k
        const dashDot = o.preset === 'boundary'
        const next = (i: number) => {
          if (dashDot) {
            const phase = i % 4
            return phase === 0 ? dash * (0.75 + 0.5 * rng()) : phase === 2 ? 0.7 * u * k : gap * (0.7 + 0.6 * rng())
          }
          return i % 2 === 0 ? dash * (0.7 + 0.6 * rng()) : gap * (0.65 + 0.75 * rng())
        }
        for (const [a, b] of onIntervals(len, next, rng() * (dash + gap))) {
          const part = slice(pts, cum, a, b)
          buckets[pick()].push(part.map((p, i) => `${i ? 'L' : 'M'}${n(p.x)} ${n(p.y)}`).join('') + (part.length === 2 && b - a < 0.8 * u ? 'h0' : ''))
        }
      }
      buckets.forEach((d, i) => {
        if (d.length)
          over.push(
            `<path d="${d.join('')}" fill="none" stroke="#000" stroke-width="${n(lw * widths[i])}" stroke-linejoin="round" stroke-linecap="${round || r.dash <= 0.5 || o.preset === 'boundary' ? 'round' : 'butt'}"/>`,
          )
      })
      continue
    }

    // casing + core polygons whose four edges wander independently
    const gap = r.gap * u * k
    const lw = r.lw * u
    const widthAt = (s: Sample) => {
      const a = o.widths?.[Math.min(s.seg, (o.widths?.length ?? 1) - 1)] ?? 1
      const b = o.widths?.[Math.min(s.seg + 1, (o.widths?.length ?? 1) - 1)] ?? a
      return a + (b - a) * s.t
    }
    const widthMod = makeNoise(rng, sharedKnots)
    const edge = [0, 1, 2, 3].map(() => makeNoise(rng, edgeKnots))
    // independent edge wobble varies the visible line weight; keep it small next to the line itself
    const amp = Math.min(0.35 * lw, 0.35 * u) * wob
    const half = (i: number) => ((gap * widthAt(samples[i])) / 2) * (1 + (widthMod(x(i)) - 0.5) * 0.16 * Math.min(wob, 1.5))
    const sh = (i: number) => swing(i, 0.55 * u * wob)
    const en = (e: number, i: number) => (edge[e](x(i)) - 0.5) * 2 * amp
    const coreL = (i: number) => Math.max(0.3 * u, half(i) + sh(i) + en(2, i))
    const coreR = (i: number) => Math.max(0.3 * u, half(i) - sh(i) + en(3, i))
    const casL = (i: number) => Math.max(coreL(i) + 0.4 * lw, half(i) + lw + sh(i) + en(0, i))
    const casR = (i: number) => Math.max(coreR(i) + 0.4 * lw, half(i) + lw - sh(i) + en(1, i))
    const poly = (l: (i: number) => number, rr: (i: number) => number) =>
      ribbonD(ribbon(samples, l).left.map((b) => b.p), ribbon(samples, rr).right.map((b) => b.p))
    under.push(`<path d="${poly(casL, casR)}" fill="#000"/>`)
    // a background tone fills the surface of the road or the water
    const surface = o.tone === undefined ? '#fff' : grey(o.tone)
    cores.push(`<path d="${poly(coreL, coreR)}" fill="${surface}"/>`)

    for (const [cap, pt, idx] of [[o.startCap, first, 0], [o.endCap, last, m - 1]] as const) {
      if (cap !== 'round') continue
      under.push(`<circle cx="${n(pt.x)}" cy="${n(pt.y)}" r="${n(half(idx) + lw)}" fill="#000"/>`)
      cores.push(`<circle cx="${n(pt.x)}" cy="${n(pt.y)}" r="${n(half(idx))}" fill="${surface}"/>`)
    }

    if (r.kind !== 'ribbon') continue

    const bank = { ...DEFAULT_BANK, ...o.bank }
    if (bank.stipple !== 'none') {
      const srng = mulberry32(o.seed)
      if (bank.stipple !== 'right') under.push(...bankStipple(ribbon(samples, (i) => half(i) + sh(i)).left, srng, u, lw, bank.band, bank.density))
      if (bank.stipple !== 'left') under.push(...bankStipple(ribbon(samples, (i) => half(i) - sh(i)).right, srng, u, lw, bank.band, bank.density))
    }

    // water ripples: short broken lines running with the current, only where the river is wide enough
    if (o.ripples ?? o.preset === 'river') {
      for (const lane of [0.5, -0.5]) {
        const lanePts = ribbon(samples, (i) => sh(i) + lane * half(i)).left.map((b) => b.p)
        const cum = cumLen(lanePts)
        const parts: string[] = []
        const next = (i: number) => (i % 2 === 0 ? (4 + 5 * rng()) * u : (5 + 10 * rng()) * u)
        for (const [a, b] of onIntervals(cum[cum.length - 1], next, rng() * 10 * u)) {
          const i = Math.max(0, cum.findIndex((c) => c >= a))
          if (half(i) < 1.6 * u || b - a < 2 * u) continue
          const part = slice(lanePts, cum, a, b)
          parts.push(part.map((p, j) => `${j ? 'L' : 'M'}${n(p.x)} ${n(p.y)}`).join(''))
        }
        if (parts.length)
          over.push(`<path d="${parts.join('')}" fill="none" stroke="#000" stroke-width="${n(0.45 * u)}" stroke-linecap="round" stroke-linejoin="round"/>`)
      }
    }

    if (o.flow) {
      const size = 1.8 * u
      let acc = 8 * u
      for (let i = 1; i < samples.length - 1; i++) {
        acc += dist(samples[i - 1].p, samples[i].p)
        if (acc < 16 * u) continue
        acc = 0
        const a = samples[i - 1].p
        const b = samples[i + 1].p
        const l = dist(a, b) || 1
        const tx = (b.x - a.x) / l
        const ty = (b.y - a.y) / l
        const c = samples[i].p
        const bx = c.x - tx * size * 0.6
        const by = c.y - ty * size * 0.6
        over.push(
          `<path d="M${n(bx - ty * size)} ${n(by + tx * size)}L${n(c.x + tx * size * 0.6)} ${n(c.y + ty * size * 0.6)}L${n(bx + ty * size)} ${n(by - tx * size)}" ` +
            `fill="none" stroke="#000" stroke-width="${n(0.8 * u)}" stroke-linejoin="round" stroke-linecap="round"/>`,
        )
      }
    }
  }
  return terrain.join('') + under.join('') + cores.join('') + over.join('') + bridges.join('') + notes.join('')
}

function renderSectionLines(p: Project, opts: RenderOptions, u: number): string {
  const s = p.sections
  if (s.display === 'off' || (opts.mode === 'export' && (s.display !== 'print' || !opts.sectionLines))) return ''
  const { w, h } = canvasPx(p.canvas)
  const ls = s.lineStyle
  const inset = ls.extendToEdge ? 0 : ls.inset * u
  const color = opts.mode === 'editor' && s.display === 'guide' ? GUIDE_COLOR : '#000'
  const base = `stroke="${color}" stroke-width="${n(ls.weight * u)}" stroke-linecap="${ls.cap}"${dashAttr(ls.dash, ls.gap, u)}`
  const out: string[] = []
  for (const v of s.vertical) {
    const x = n(v * w)
    out.push(`<line x1="${x}" y1="${n(inset)}" x2="${x}" y2="${n(h - inset)}" ${base}/>`)
  }
  for (const v of s.horizontal) {
    const y = n(v * h)
    out.push(`<line x1="${n(inset)}" y1="${y}" x2="${n(w - inset)}" y2="${y}" ${base}/>`)
  }
  return `<g class="section-lines">${out.join('')}</g>`
}

function renderSectionLabels(p: Project, u: number): string {
  const lab = p.sections.labeling
  if (!lab.enabled) return ''
  const { xs, ys } = boundaries(p)
  const { w, h } = canvasPx(p.canvas)
  const fs = lab.fontSize * u
  const pad = (p.canvas.frame.enabled ? p.canvas.frame.margin * u : 0) + fs * 1.1
  const name = (scheme: string, i: number) => (scheme === 'letters' ? letters(i) : String(i + 1))
  const text = (x: number, y: number, s: string) =>
    `<text x="${n(x)}" y="${n(y)}" font-size="${n(fs)}" text-anchor="middle" dominant-baseline="central" ` +
    `font-family="Georgia, 'Times New Roman', serif" fill="#000" stroke="#fff" stroke-width="${n(fs * 0.35)}" paint-order="stroke">${s}</text>`
  const out: string[] = []
  const top = lab.position !== 'br'
  const bottom = lab.position !== 'tl'
  const left = lab.position !== 'br'
  const right = lab.position !== 'tl'
  for (let c = 0; c < p.sections.columns; c++) {
    const x = (xs[c] + xs[c + 1]) / 2
    const s = name(lab.columnScheme, c)
    if (top) out.push(text(x, pad, s))
    if (bottom) out.push(text(x, h - pad, s))
  }
  for (let r = 0; r < p.sections.rows; r++) {
    const y = (ys[r] + ys[r + 1]) / 2
    const s = name(lab.rowScheme, r)
    if (left) out.push(text(pad, y, s))
    if (right) out.push(text(w - pad, y, s))
  }
  return `<g class="section-labels">${out.join('')}</g>`
}

function renderFrame(p: Project, u: number): string {
  const f = p.canvas.frame
  const { w, h } = canvasPx(p.canvas)
  const m = f.margin * u
  return `<rect x="${n(m)}" y="${n(m)}" width="${n(w - 2 * m)}" height="${n(h - 2 * m)}" fill="none" stroke="#000" stroke-width="${n(f.weight * u)}"/>`
}

/** Map content in document coordinates, clipped to the canvas. */
export function renderContent(p: Project, opts: RenderOptions): string {
  const u = p.styleSheet.unit
  // far enough to leave the canvas from anywhere inside it
  const reach = 1.1 * Math.hypot(canvasPx(p.canvas).w, canvasPx(p.canvas).h)
  const { w, h } = canvasPx(p.canvas)
  const sections = renderSectionLines(p, opts, u)
  const ctx: SpriteCollector = {
    used: new Map(),
    metersPerPx: metersPerPx(p.canvas),
    canvas: { w, h },
    roads: p.layers.flatMap((l) => (l.visible ? l.objects.filter((o) => o.type === 'Line' && o.preset !== 'boundary').map((o) => o.points) : [])),
    lines: p.layers.flatMap((l) => (l.visible ? l.objects.flatMap((o) => (o.type === 'Line' && o.preset !== 'boundary' && o.points.length >= 2 ? [lineGeometry(o, u)] : [])) : [])),
  }
  const z = p.sections.zOrder
  const parts: string[] = []
  const showGrid = opts.grid !== false
  if (z === 'bottom') parts.push(sections)
  if (showGrid) parts.push(gridMarkup(p, u, ctx.metersPerPx, 'under'))
  for (const layer of p.layers) {
    if (layer.visible) parts.push(`<g data-layer="${layer.id}">${renderLayerObjects(layer.objects, u, reach, ctx)}</g>`)
    if (z === 'above-terrain' && layer.kind === 'terrain' && layer === lastTerrain(p)) parts.push(sections)
  }
  if (showGrid) parts.push(gridMarkup(p, u, ctx.metersPerPx, 'over'))
  if (z === 'top') parts.push(sections)
  if (opts.sectionLabels) parts.push(renderSectionLabels(p, u))
  if (opts.frame && p.canvas.frame.enabled) parts.push(renderFrame(p, u))
  return `<defs><clipPath id="page-clip"><rect width="${n(w)}" height="${n(h)}"/></clipPath></defs>${spriteDefs(ctx.used)}<g clip-path="url(#page-clip)">${parts.join('')}</g>`
}

const lastTerrain = (p: Project) => [...p.layers].reverse().find((l) => l.kind === 'terrain')

/** Standalone SVG document for `region` (defaults to the whole canvas), at `pixelRatio` output pixels per doc px. */
export function renderSvg(
  p: Project,
  opts: RenderOptions,
  region?: Rect,
  pixelRatio = 1,
  background: 'white' | 'transparent' = p.canvas.background,
  crisp = false,
): string {
  const { w, h } = canvasPx(p.canvas)
  const r = region ?? { x: 0, y: 0, w, h }
  const bg = background === 'white' ? `<rect x="0" y="0" width="${n(w)}" height="${n(h)}" fill="#fff"/>` : ''
  const content = renderContent(p, opts)
  // an exported file must carry its own fonts; in the editor the page's stylesheet already provides them
  const css = opts.mode === 'export' ? fontFaceCss(content) : ''
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${Math.round(r.w * pixelRatio)}" height="${Math.round(r.h * pixelRatio)}" ` +
    `viewBox="${n(r.x)} ${n(r.y)} ${n(r.w)} ${n(r.h)}"${crisp ? ' shape-rendering="crispEdges"' : ''}>` +
    (css ? `<style>${css}</style>` : '') +
    bg +
    content +
    `</svg>`
  )
}
