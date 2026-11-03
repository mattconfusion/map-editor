import type { LabelFont, LabelObject, Pt } from '../model/types'
import { wobbleOf } from '../model/wobble'
import { mulberry32 } from '../util/prng'
import { flatten, pathD, ribbon } from './geometry'
import { grey } from './tone'

export const FONT_STACKS: Record<LabelFont, string> = {
  old: "'Palatino Linotype','Book Antiqua',Palatino,'Iowan Old Style',Georgia,serif",
  serif: "Georgia,'Times New Roman',serif",
  sans: "'Gill Sans','Trebuchet MS',Helvetica,Arial,sans-serif",
  mono: "'Courier New',Courier,monospace",
  // Computer Modern, as used by LaTeX. The bundled CMU fonts come first; installed Latin Modern or Computer Modern are the fallback
  cm: "'CMU Serif','Computer Modern Serif','Latin Modern Roman','Computer Modern',Georgia,serif",
  cmss: "'CMU Sans Serif','Computer Modern Sans','Latin Modern Sans',Helvetica,Arial,sans-serif",
  cmtt: "'CMU Typewriter Text','Computer Modern Typewriter','Latin Modern Mono','Courier New',monospace",
}
export const FONT_LABELS: Record<LabelFont, string> = {
  old: 'Old-style serif',
  serif: 'Serif',
  sans: 'Sans',
  mono: 'Mono',
  cm: 'Computer Modern (LaTeX)',
  cmss: 'Computer Modern Sans',
  cmtt: 'Computer Modern Typewriter',
}

const n2 = (v: number) => Math.round(v * 100) / 100
export const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

type Style = Pick<LabelObject, 'font' | 'size' | 'bold' | 'italic' | 'spacing' | 'color' | 'halo'>

/** SVG presentation attributes for a run of text, including the knock-out halo. */
export function textAttrs(s: Style, u: number): string {
  const fs = s.size * u
  const ink = s.color === 'white' ? '#fff' : '#000'
  const halo = s.color === 'white' ? '#000' : '#fff'
  return (
    `font-family="${FONT_STACKS[s.font]}" font-size="${n2(fs)}"` +
    (s.bold ? ' font-weight="bold"' : '') +
    (s.italic ? ' font-style="italic"' : '') +
    (s.spacing ? ` letter-spacing="${n2(s.spacing * fs)}"` : '') +
    ` fill="${ink}"` +
    (s.halo ? ` stroke="${halo}" stroke-width="${n2(fs * 0.28)}" stroke-linejoin="round" paint-order="stroke fill"` : '')
  )
}

/** Rough width of a line of text, used to size the arc of a bent label and to hit-test labels. */
export function textWidth(line: string, size: number, spacing: number): number {
  return line.length * size * (0.56 + spacing)
}

/**
 * Per-letter hand for a line of text: a slight shift of each letter's baseline and a slight tilt, as if the
 * letters were written one at a time. Returns the `dy` and `rotate` lists SVG wants (one value per letter, with
 * `dy` as the change from the previous letter) and the baseline shift the line ends on. `first` is the offset
 * (px) the line starts from. `wob` = 0 asks for nothing.
 */
function letterHand(chars: number, rng: () => number, fs: number, wob: number, first: number, prev: number) {
  const dy: number[] = []
  const rotate: number[] = []
  let shift = prev
  for (let i = 0; i < chars; i++) {
    const j = (rng() - 0.5) * 2 * 0.045 * fs * wob
    dy.push((i === 0 ? first : 0) + j - shift)
    shift = j
    rotate.push((rng() - 0.5) * 2 * 2.2 * wob)
  }
  const list = (v: number[]) => v.map((x) => n2(x)).join(' ')
  return { dy: list(dy), rotate: list(rotate), end: shift }
}

/**
 * A text label. With one node it is straight, optionally rotated, bent into an arc, or on several
 * lines. With two or more it runs along the path through the nodes, flipped if need be so it reads
 * left to right. `wobble` gives the letters a hand, and a background tone puts a box (or, on a path,
 * a band) behind the text.
 */
export function labelMarkup(o: LabelObject, u: number): string {
  const text = o.caps ? o.text.toUpperCase() : o.text
  if (!text.trim() || o.points.length === 0) return ''
  const fs = o.size * u
  const attrs = textAttrs(o, u)
  const anchor = o.align
  const offset = o.align === 'start' ? '0%' : o.align === 'end' ? '100%' : '50%'
  const wob = wobbleOf(o)
  const rng = mulberry32(o.seed)
  const bg = o.tone === undefined ? null : grey(o.tone)

  if (o.points.length >= 2) {
    let pts: Pt[] = o.points
    if (pts[pts.length - 1].x < pts[0].x) pts = [...pts].reverse()
    const id = `lbl-${o.id}`
    const line = text.replace(/\n/g, ' ')
    let band = ''
    if (bg) {
      // a band of tone along the path, offset by the same amount as the text
      const samples = flatten(pts, o.smooth, Math.max(1.5 * u, 2))
      const centre = ribbon(samples, () => o.lift * u).left.map((b) => b.p)
      band = `<path d="${centre.map((p, i) => `${i ? 'L' : 'M'}${n2(p.x)} ${n2(p.y)}`).join('')}" fill="none" stroke="${bg}" stroke-width="${n2(fs * 1.6)}" stroke-linecap="round" stroke-linejoin="round"/>`
    }
    let inner = esc(line)
    if (wob) {
      const h = letterHand([...line].length, rng, fs, wob, 0, 0)
      inner = `<tspan dy="${h.dy}" rotate="${h.rotate}">${inner}</tspan>`
    }
    return (
      band +
      `<defs><path id="${id}" d="${pathD(pts, o.smooth)}" fill="none"/></defs>` +
      `<text ${attrs} dy="${n2(o.lift * u + fs * 0.32)}"><textPath href="#${id}" startOffset="${offset}" text-anchor="${anchor}">${inner}</textPath></text>`
    )
  }

  const c = o.points[0]
  const lines = text.split('\n')
  const rotAttr = o.rotation ? `rotate(${n2(o.rotation)} ${n2(c.x)} ${n2(c.y)})` : ''
  const rot = rotAttr ? ` transform="${rotAttr}"` : ''

  if (o.bend && lines.length === 1) {
    // the arc is a quadratic through the label's own width
    const w = textWidth(lines[0], fs, o.spacing)
    const id = `lbl-${o.id}`
    const sag = o.bend * w * 0.28
    const arc = `M${n2(c.x - w / 2)} ${n2(c.y)}Q${n2(c.x)} ${n2(c.y - 2 * sag)} ${n2(c.x + w / 2)} ${n2(c.y)}`
    let inner = esc(lines[0])
    if (wob) {
      const h = letterHand([...lines[0]].length, rng, fs, wob, 0, 0)
      inner = `<tspan dy="${h.dy}" rotate="${h.rotate}">${inner}</tspan>`
    }
    const band = bg
      ? `<path d="${arc}" fill="none" stroke="${bg}" stroke-width="${n2(fs * 1.6)}" stroke-linecap="round"${rot}/>`
      : ''
    return (
      band +
      `<defs><path id="${id}" d="${arc}" fill="none"/></defs>` +
      `<text ${attrs} dy="${n2(fs * 0.32)}"${rot}><textPath href="#${id}" startOffset="50%" text-anchor="middle">${inner}</textPath></text>`
    )
  }

  const lh = 1.15
  const first = 0.32 - ((lines.length - 1) * lh) / 2
  let shift = 0
  const spans = lines
    .map((l, i) => {
      if (!wob) return `<tspan x="${n2(c.x)}" dy="${i === 0 ? first : lh}em">${esc(l)}</tspan>`
      // with a hand, every letter has its own offsets, so the line break is in px rather than em
      const h = letterHand([...l].length, rng, fs, wob, (i === 0 ? first : lh) * fs, shift)
      shift = h.end
      return `<tspan x="${n2(c.x)}" dy="${h.dy}" rotate="${h.rotate}">${esc(l)}</tspan>`
    })
    .join('')
  let box = ''
  if (bg) {
    // the box the text fills, with some room round it; its corners wander with the hand
    const w = Math.max(fs, ...lines.map((l) => textWidth(l, fs, o.spacing))) * 1.12 + fs * 0.6
    const h = lines.length * fs * 1.15 + fs * 0.5
    const x0 = o.align === 'start' ? c.x - fs * 0.3 : o.align === 'end' ? c.x - w + fs * 0.3 : c.x - w / 2
    const y0 = c.y - h / 2
    box = wob
      ? `<path d="${[[x0, y0], [x0 + w, y0], [x0 + w, y0 + h], [x0, y0 + h]]
          .map(([x, y], i) => `${i ? 'L' : 'M'}${n2(x + (rng() - 0.5) * 0.2 * fs * wob)} ${n2(y + (rng() - 0.5) * 0.2 * fs * wob)}`)
          .join('')}Z" fill="${bg}"${rot}/>`
      : `<rect x="${n2(x0)}" y="${n2(y0)}" width="${n2(w)}" height="${n2(h)}" rx="${n2(fs * 0.2)}" fill="${bg}"${rot}/>`
  }
  return box + `<text ${attrs} x="${n2(c.x)}" y="${n2(c.y)}" text-anchor="${anchor}"${rot}>${spans}</text>`
}
