import type { Anchor, Canvas, Layer, MapObject, Project, Pt, Rect, SectionLineStyle, Sections, Units } from './types'
import { MAX_PX, round, toPx } from './units'
import { newId } from '../util/prng'

export interface NewMapOptions {
  name: string
  shape: Canvas['shape']
  width: number
  height: number
  units: Units
  dpi: number
  background: Canvas['background']
  frame: boolean
  scale: number | null
  columns: number
  rows: number
}

export const defaultNewMap: NewMapOptions = {
  name: 'Untitled map',
  shape: 'rectangle',
  width: 297,
  height: 210,
  units: 'mm',
  dpi: 150,
  background: 'white',
  frame: true,
  // 1:72, the standard map scale
  scale: 72,
  columns: 3,
  rows: 2,
}

export const SECTION_PRESETS: Record<string, SectionLineStyle> = {
  'Long dash': { dash: 14, gap: 6, weight: 0.9, cap: 'butt', extendToEdge: true, inset: 0 },
  'Short dash': { dash: 5, gap: 4, weight: 0.9, cap: 'butt', extendToEdge: true, inset: 0 },
  Dotted: { dash: 0.1, gap: 3.5, weight: 1.3, cap: 'round', extendToEdge: true, inset: 0 },
  'Solid thin': { dash: 0, gap: 0, weight: 0.8, cap: 'butt', extendToEdge: true, inset: 0 },
}

export const canvasPx = (c: Canvas) => ({
  w: toPx(c.width, c.units, c.dpi),
  h: toPx(c.height, c.units, c.dpi),
})

export const evenPositions = (n: number) => Array.from({ length: Math.max(0, n - 1) }, (_, i) => (i + 1) / n)

export function defaultLayers(): Layer[] {
  return [
    { id: newId(), name: 'Terrain', kind: 'terrain', visible: true, locked: false, objects: [] },
    { id: newId(), name: 'Annotation', kind: 'annotation', visible: true, locked: false, objects: [] },
  ]
}

export function createProject(o: NewMapOptions): Project {
  const height = o.shape === 'square' ? o.width : o.height
  const canvas: Canvas = {
    shape: o.shape,
    width: o.width,
    height,
    units: o.units,
    dpi: o.dpi,
    background: o.background,
    scale: o.scale,
    frame: { enabled: o.frame, weight: 2, margin: 2 },
  }
  const { w, h } = canvasPx(canvas)
  const sections: Sections = {
    columns: o.columns,
    rows: o.rows,
    mode: 'uniform',
    vertical: evenPositions(o.columns),
    horizontal: evenPositions(o.rows),
    lineStyle: { ...SECTION_PRESETS['Long dash'] },
    labeling: { enabled: false, columnScheme: 'letters', rowScheme: 'numbers', position: 'tl', fontSize: 8 },
    display: 'print',
    zOrder: 'above-terrain',
  }
  return {
    version: 1,
    name: o.name,
    canvas,
    sections,
    layers: defaultLayers(),
    styleSheet: { unit: Math.max(0.5, round(Math.max(w, h) / 900, 1)) },
  }
}

/** Longest canvas side in px; used to reject sizes the browser cannot rasterize. */
export const exceedsLimit = (c: Canvas) => {
  const { w, h } = canvasPx(c)
  return Math.max(w, h) > MAX_PX
}

export function setGrid(p: Project, columns: number, rows: number): void {
  const s = p.sections
  s.columns = columns
  s.rows = rows
  s.vertical = evenPositions(columns)
  s.horizontal = evenPositions(rows)
  s.mode = 'uniform'
}

export function resetEven(p: Project): void {
  p.sections.vertical = evenPositions(p.sections.columns)
  p.sections.horizontal = evenPositions(p.sections.rows)
}

const anchorFactor: Record<Anchor, [number, number]> = {
  tl: [0, 0], t: [0.5, 0], tr: [1, 0],
  l: [0, 0.5], c: [0.5, 0.5], r: [1, 0.5],
  bl: [0, 1], b: [0.5, 1], br: [1, 1],
}

function anchorShift(p: Project, newW: number, newH: number, anchor: Anchor): Pt {
  const { w, h } = canvasPx(p.canvas)
  const [fx, fy] = anchorFactor[anchor]
  return { x: (newW - w) * fx, y: (newH - h) * fy }
}

/** Number of objects with any node outside the canvas after an anchored resize. */
export function cropCount(p: Project, newW: number, newH: number, anchor: Anchor): number {
  const d = anchorShift(p, newW, newH, anchor)
  let n = 0
  for (const layer of p.layers)
    for (const o of layer.objects)
      if (o.points.some((pt) => pt.x + d.x < 0 || pt.y + d.y < 0 || pt.x + d.x > newW || pt.y + d.y > newH)) n++
  return n
}

/**
 * Resize the canvas in place. `anchor` mode keeps objects at their size and moves them with the
 * chosen anchor; `scale` mode scales all content. Section lines are stored as fractions so they
 * follow the canvas in both modes.
 */
export function resizeCanvas(
  p: Project,
  width: number,
  height: number,
  units: Units,
  mode: 'anchor' | 'scale',
  anchor: Anchor,
): void {
  const next = { ...p.canvas, width, height, units }
  const { w: newW, h: newH } = canvasPx(next)
  const { w, h } = canvasPx(p.canvas)
  if (mode === 'anchor') {
    const d = anchorShift(p, newW, newH, anchor)
    const move = (pt: Pt) => ({ x: pt.x + d.x, y: pt.y + d.y })
    for (const l of p.layers)
      for (const o of l.objects) {
        o.points = o.points.map(move)
        if (o.type === 'Scatter') o.holes = o.holes.map((h) => h.map(move))
      }
  } else {
    const sx = newW / w
    const sy = newH / h
    const scale = (pt: Pt) => ({ x: pt.x * sx, y: pt.y * sy })
    for (const l of p.layers)
      for (const o of l.objects) {
        o.points = o.points.map(scale)
        if (o.type === 'Scatter') o.holes = o.holes.map((h) => h.map(scale))
      }
    p.styleSheet.unit = round(p.styleSheet.unit * Math.min(sx, sy), 2)
  }
  p.canvas = next
}

export const letters = (i: number): string => {
  let s = ''
  let n = i
  do {
    s = String.fromCharCode(65 + (n % 26)) + s
    n = Math.floor(n / 26) - 1
  } while (n >= 0)
  return s
}

export const sectionName = (p: Project, col: number, row: number) => {
  const l = p.sections.labeling
  const c = l.columnScheme === 'letters' ? letters(col) : String(col + 1)
  const r = l.rowScheme === 'letters' ? letters(row) : String(row + 1)
  return `${c}${r}`
}

/** Section boundaries in px, including the canvas edges. */
export function boundaries(p: Project) {
  const { w, h } = canvasPx(p.canvas)
  return {
    xs: [0, ...p.sections.vertical.map((v) => v * w), w],
    ys: [0, ...p.sections.horizontal.map((v) => v * h), h],
  }
}

export function sectionRect(p: Project, col: number, row: number, overlap = 0): Rect {
  const { xs, ys } = boundaries(p)
  const { w, h } = canvasPx(p.canvas)
  const x0 = Math.max(0, xs[col] - overlap)
  const y0 = Math.max(0, ys[row] - overlap)
  const x1 = Math.min(w, xs[col + 1] + overlap)
  const y1 = Math.min(h, ys[row + 1] + overlap)
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }
}

/** Insert a node, keeping per-node widths in sync (the new node gets the neighbours' average width). */
export function insertNode(o: MapObject, index: number, pt: Pt): void {
  o.points.splice(index, 0, pt)
  if (o.type === 'Line' && o.widths) {
    const a = o.widths[index - 1] ?? o.widths[index] ?? 1
    const b = o.widths[index] ?? a
    o.widths.splice(index, 0, (a + b) / 2)
  }
}

/** Fewest nodes an object can keep: closed shapes need 3, a brush stroke or stamp 1, anything else 2. */
export const minNodes = (o: MapObject) =>
  o.type === 'Stamp' || o.type === 'Bridge' || o.type === 'Compass' || o.type === 'ScaleBar' ? 1 : o.type === 'Label' ? 1 : o.type === 'Scatter' ? (o.shape === 'polygon' ? 3 : 1) : o.type === 'Hill' && o.closed ? 3 : 2

export function removeNode(o: MapObject, index: number): void {
  if (o.points.length <= minNodes(o)) return
  o.points.splice(index, 1)
  if (o.type === 'Line') o.widths?.splice(index, 1)
}

export function findObject(p: Project, id: string | null) {
  if (!id) return null
  for (const layer of p.layers) {
    const object = layer.objects.find((o) => o.id === id)
    if (object) return { layer, object }
  }
  return null
}
