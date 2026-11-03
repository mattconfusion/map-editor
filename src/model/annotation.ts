import type { ArrowObject, CompassObject, LabelObject, LabelPreset, Project, Pt, RealUnit, ScaleBarObject } from './types'
import { canvasPx } from './project'
import { REAL_UNIT_M, metersPerPx } from './units'
import { newId, newSeed } from '../util/prng'

type LabelMake = Pick<LabelObject, 'text' | 'font' | 'size' | 'bold' | 'italic' | 'caps' | 'spacing' | 'halo' | 'align'>

/** Sizes in (u). */
export const LABEL_PRESETS: Record<LabelPreset, { label: string; make: LabelMake }> = {
  place: { label: 'Place name', make: { text: 'Place name', font: 'old', size: 7, bold: false, italic: false, caps: true, spacing: 0.14, halo: true, align: 'middle' } },
  region: { label: 'Region name', make: { text: 'Region name', font: 'old', size: 12, bold: false, italic: false, caps: true, spacing: 0.4, halo: true, align: 'middle' } },
  river: { label: 'River name', make: { text: 'River name', font: 'old', size: 6, bold: false, italic: true, caps: false, spacing: 0.06, halo: true, align: 'middle' } },
  height: { label: 'Spot height', make: { text: '412', font: 'serif', size: 4.5, bold: false, italic: true, caps: false, spacing: 0, halo: true, align: 'middle' } },
  coord: { label: 'Grid reference', make: { text: 'B2', font: 'mono', size: 4.5, bold: true, italic: false, caps: true, spacing: 0.05, halo: true, align: 'middle' } },
}

export function createLabel(preset: LabelPreset, points: Pt[], index: number): LabelObject {
  const def = LABEL_PRESETS[preset]
  return {
    id: newId(),
    type: 'Label',
    name: `${def.label} ${index}`,
    seed: newSeed(),
    preset,
    points,
    ...def.make,
    color: 'black',
    rotation: 0,
    bend: 0,
    lift: 0,
    smooth: true,
  }
}

export type ArrowKind = 'route' | 'filled' | 'dashed' | 'dotted' | 'block'

export const ARROW_KINDS: Record<ArrowKind, { label: string; patch: Partial<ArrowObject> }> = {
  route: { label: 'Arrow (open head)', patch: { kind: 'line', head: 'open', shaft: 'solid' } },
  filled: { label: 'Arrow (filled head)', patch: { kind: 'line', head: 'filled', shaft: 'solid' } },
  dashed: { label: 'Dashed route', patch: { kind: 'line', head: 'filled', shaft: 'dashed' } },
  dotted: { label: 'Dotted route', patch: { kind: 'line', head: 'open', shaft: 'dotted' } },
  block: { label: 'Tactical block arrow', patch: { kind: 'block', head: 'filled', shaft: 'solid' } },
}

export function createArrow(kind: ArrowKind, points: Pt[], index: number): ArrowObject {
  return {
    id: newId(),
    type: 'Arrow',
    name: `${ARROW_KINDS[kind].label} ${index}`,
    seed: newSeed(),
    points,
    smooth: true,
    kind: 'line',
    head: 'filled',
    shaft: 'solid',
    double: false,
    width: 1.1,
    headSize: 7,
    bodyWidth: 5,
    fill: 'white',
    text: '',
    ...ARROW_KINDS[kind].patch,
  }
}

export function createCompass(style: CompassObject['style'], at: Pt, index: number): CompassObject {
  return {
    id: newId(),
    type: 'Compass',
    name: `${style === 'rose' ? 'Compass rose' : 'North arrow'} ${index}`,
    seed: newSeed(),
    points: [at],
    style,
    size: style === 'rose' ? 46 : 38,
    rotation: 0,
  }
}

/** A round number (1, 2 or 5 × a power of ten) at or just below `v`. */
export function niceNumber(v: number): number {
  if (!(v > 0)) return 1
  const exp = Math.floor(Math.log10(v))
  const f = v / 10 ** exp
  return (f < 2 ? 1 : f < 5 ? 2 : 5) * 10 ** exp
}

/** A scale bar that fills about a fifth of the map's width, in round numbers. */
export function niceBar(p: Project): Pick<ScaleBarObject, 'segments' | 'segmentValue' | 'unit'> {
  const mpp = metersPerPx(p.canvas)
  const segments = 4
  if (!mpp) return { segments, segmentValue: 1, unit: 'km' }
  const meters = canvasPx(p.canvas).w * 0.2 * mpp
  const unit: RealUnit = meters >= 2000 ? 'km' : 'm'
  return { segments, segmentValue: niceNumber(meters / REAL_UNIT_M[unit] / segments), unit }
}

export function createScaleBar(at: Pt, p: Project, index: number): ScaleBarObject {
  return {
    id: newId(),
    type: 'ScaleBar',
    name: `Scale bar ${index}`,
    seed: newSeed(),
    points: [at],
    height: 3.2,
    fontSize: 4.5,
    ...niceBar(p),
  }
}

export const DEFAULT_GRID = {
  enabled: true,
  spacing: 500,
  unit: 'm' as const,
  style: 'dashed' as const,
  weight: 0.35,
  labels: true,
  labelEdges: 'tl' as const,
  fontSize: 4,
  order: 'under' as const,
}
