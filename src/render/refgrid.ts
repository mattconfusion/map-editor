import type { Project } from '../model/types'
import { canvasPx } from '../model/project'
import { REAL_UNIT_M, toPx } from '../model/units'
import { FONT_STACKS } from './text'

const n2 = (v: number) => Math.round(v * 100) / 100
const fmt = (v: number) => String(Number(v.toFixed(2)))

/** Spacing of the reference grid in px, or null when it cannot be worked out (no map scale, or too dense). */
export function gridSpacingPx(p: Project, mPerPx: number | null): number | null {
  const g = p.grid
  if (!g) return null
  const px = g.unit === 'canvas' ? toPx(g.spacing, p.canvas.units, p.canvas.dpi) : mPerPx ? (g.spacing * REAL_UNIT_M[g.unit]) / mPerPx : 0
  return px > 0 ? px : null
}

/**
 * The fine reference grid: regular lines (dashed, dotted or solid) or small crosses at each
 * intersection, with coordinate numbers along the edges. Real-world spacing needs a map scale.
 */
export function gridMarkup(p: Project, u: number, mPerPx: number | null, when: 'under' | 'over'): string {
  const g = p.grid
  if (!g || !g.enabled || g.order !== when) return ''
  const step = gridSpacingPx(p, mPerPx)
  const { w, h } = canvasPx(p.canvas)
  // a grid closer than this is just a grey tone, and a runaway spacing would build thousands of lines
  if (!step || step < 6 * u || w / step + h / step > 400) return ''
  const sw = n2(g.weight * u)
  const xs: number[] = []
  const ys: number[] = []
  for (let x = step; x < w - 1; x += step) xs.push(x)
  for (let y = h - step; y > 1; y -= step) ys.push(y)

  let d = ''
  if (g.style === 'ticks') {
    const t = 1.8 * u
    for (const x of xs) for (const y of ys) d += `M${n2(x - t)} ${n2(y)}H${n2(x + t)}M${n2(x)} ${n2(y - t)}V${n2(y + t)}`
  } else {
    for (const x of xs) d += `M${n2(x)} 0V${n2(h)}`
    for (const y of ys) d += `M0 ${n2(y)}H${n2(w)}`
  }
  const dash = g.style === 'dashed' ? ` stroke-dasharray="${n2(5 * u)} ${n2(3 * u)}"` : g.style === 'dotted' ? ` stroke-dasharray="${n2(0.1 * u)} ${n2(2.4 * u)}" stroke-linecap="round"` : ''
  let out = `<g class="ref-grid"><path d="${d}" fill="none" stroke="#000" stroke-width="${sw}"${dash}/>`

  if (g.labels) {
    const fs = g.fontSize * u
    const pad = (p.canvas.frame.enabled ? p.canvas.frame.margin * u : 0) + fs * 1.1
    const top = g.labelEdges !== 'br'
    const bottom = g.labelEdges !== 'tl'
    const left = g.labelEdges !== 'br'
    const right = g.labelEdges !== 'tl'
    const text = (x: number, y: number, s: string, anchor = 'middle') =>
      `<text x="${n2(x)}" y="${n2(y)}" text-anchor="${anchor}" dominant-baseline="central" font-family="${FONT_STACKS.mono}" font-size="${n2(fs)}" fill="#000" stroke="#fff" stroke-width="${n2(fs * 0.3)}" stroke-linejoin="round" paint-order="stroke fill">${s}</text>`
    const unit = g.unit === 'canvas' ? p.canvas.units : g.unit
    xs.forEach((x, i) => {
      const s = fmt((i + 1) * g.spacing)
      if (top) out += text(x, pad, s)
      if (bottom) out += text(x, h - pad, s)
    })
    // northings count up from the bottom edge
    ys.forEach((y, i) => {
      const s = fmt((i + 1) * g.spacing)
      // side labels hang off the edge so a long number is never cut by it
      const side = (p.canvas.frame.enabled ? p.canvas.frame.margin * u : 0) + 0.6 * fs
      if (left) out += text(side, y, s, 'start')
      if (right) out += text(w - side, y, s, 'end')
    })
    out += text(pad, pad, unit)
  }
  return out + '</g>'
}
