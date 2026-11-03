import type { Project, Rect } from '../model/types'
import { canvasPx, sectionName, sectionRect } from '../model/project'
import { MAX_PX } from '../model/units'
import { renderSvg } from '../render/svg'
import { loadFonts } from '../render/fonts'

export interface ExportOptions {
  format: 'svg' | 'png'
  /** output pixels per document pixel */
  pixelRatio: number
  scope: 'full' | 'section' | 'all'
  section: { col: number; row: number }
  /** overlap between neighbouring section tiles, in document px */
  overlap: number
  background: 'white' | 'transparent'
  oneBit: boolean
  frame: boolean
  sectionLines: boolean
  sectionLabels: boolean
  /** the fine reference grid, if the project has one */
  grid: boolean
}

export interface ExportJob {
  filename: string
  region: Rect
}

export function planJobs(p: Project, o: ExportOptions): ExportJob[] {
  const base = p.name.trim().replace(/[^\w.-]+/g, '_') || 'map'
  const { w, h } = canvasPx(p.canvas)
  if (o.scope === 'full') return [{ filename: base, region: { x: 0, y: 0, w, h } }]
  if (o.scope === 'section') {
    const { col, row } = o.section
    return [{ filename: `${base}_${sectionName(p, col, row)}`, region: sectionRect(p, col, row, o.overlap) }]
  }
  const jobs: ExportJob[] = []
  for (let row = 0; row < p.sections.rows; row++)
    for (let col = 0; col < p.sections.columns; col++)
      jobs.push({ filename: `${base}_${sectionName(p, col, row)}`, region: sectionRect(p, col, row, o.overlap) })
  return jobs
}

export const outputSize = (region: Rect, ratio: number) => ({
  w: Math.round(region.w * ratio),
  h: Math.round(region.h * ratio),
})

export const tooLarge = (region: Rect, ratio: number) => {
  const s = outputSize(region, ratio)
  return Math.max(s.w, s.h) > MAX_PX
}

function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

function svgFor(p: Project, o: ExportOptions, job: ExportJob, pixelRatio: number, crisp: boolean) {
  return renderSvg(
    p,
    { mode: 'export', sectionLines: o.sectionLines, sectionLabels: o.sectionLabels, frame: o.frame, grid: o.grid },
    job.region,
    pixelRatio,
    o.background,
    crisp,
  )
}

async function rasterize(svg: string, w: number, h: number, o: ExportOptions): Promise<Blob> {
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }))
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d', { willReadFrequently: o.oneBit })!
    ctx.drawImage(img, 0, 0, w, h)
    if (o.oneBit) threshold(ctx, w, h, o.background === 'transparent')
    return await new Promise((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error('PNG encode failed'))), 'image/png'))
  } finally {
    URL.revokeObjectURL(url)
  }
}

// 4x4 ordered-dither matrix: greys become dot patterns, so a 30% grey prints as about 30% black dots
const BAYER = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
]

/**
 * True 1-bit output: every pixel becomes pure black or pure white (or transparent). Pure black and pure
 * white stay as they are; greys, such as an area's background tone, are dithered into dots.
 */
export function toOneBit(d: Uint8ClampedArray, width: number, transparent: boolean) {
  for (let i = 0; i < d.length; i += 4) {
    const px = i / 4
    const a = d[i + 3] / 255
    const lum = (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) * a + 255 * (1 - a)
    const limit = ((BAYER[Math.floor(px / width) % 4][px % width % 4] + 0.5) / 16) * 255
    const black = lum < limit
    d[i] = d[i + 1] = d[i + 2] = black ? 0 : 255
    d[i + 3] = black || !transparent ? 255 : 0
  }
}

function threshold(ctx: CanvasRenderingContext2D, w: number, h: number, transparent: boolean) {
  const img = ctx.getImageData(0, 0, w, h)
  toOneBit(img.data, w, transparent)
  ctx.putImageData(img, 0, 0)
}

export async function runExport(p: Project, o: ExportOptions): Promise<number> {
  // exported files embed the fonts they use, so make sure the bundled ones have been read
  await loadFonts()
  const jobs = planJobs(p, o)
  for (const job of jobs) {
    if (o.format === 'svg') {
      download(new Blob([svgFor(p, o, job, 1, false)], { type: 'image/svg+xml' }), `${job.filename}.svg`)
    } else {
      const { w, h } = outputSize(job.region, o.pixelRatio)
      const blob = await rasterize(svgFor(p, o, job, o.pixelRatio, o.oneBit), w, h, o)
      download(blob, `${job.filename}.png`)
    }
  }
  return jobs.length
}

export function saveProjectFile(p: Project) {
  download(new Blob([JSON.stringify(p, null, 2)], { type: 'application/json' }), `${p.name.trim() || 'map'}.mapproj.json`)
}
