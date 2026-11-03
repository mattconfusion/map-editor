import type { HillObject, HillParams, HillPreset, Pt } from './types'
import { newId } from '../util/prng'

interface PresetDef {
  label: string
  params: HillParams
  stipple: HillObject['stipple']
}

/** Values for the optional params when a file saved before they existed omits them. */
export const HILL_DEFAULTS = { edgeDash: 0, drift: 0, curve: 0, breaks: 0 }

const base: HillParams = {
  spacing: 3.6,
  minLen: 10,
  maxLen: 30,
  taper: 0.75,
  angleJitter: 4,
  rows: 1,
  rowOffset: 30,
  rowFalloff: 0.75,
  weight: 0.5,
  gaps: 0.08,
  edge: 'none',
  edgeGap: 1.4,
  edgeWeight: 0.55,
  edgeDash: 0,
  drift: 10,
  curve: 0.7,
  breaks: 0.2,
  roundEnds: false,
}

/** Lengths in (u). Tuned so that long, fine strokes read like hand-inked hachures. */
export const HILL_PRESETS: Record<HillPreset, PresetDef> = {
  gentle: {
    label: 'Gentle hill',
    params: { ...base, rows: 3, rowOffset: 30, rowFalloff: 0.75 },
    stipple: { enabled: false, density: 0.8, width: 7, side: 'behind' },
  },
  steep: {
    label: 'Steep hill',
    params: {
      ...base, spacing: 3.4, minLen: 14, maxLen: 40, taper: 0.6, angleJitter: 2.5, drift: 8, breaks: 0.15,
      edge: 'double', edgeDash: 14,
    },
    stipple: { enabled: true, density: 0.65, width: 8, side: 'behind' },
  },
  escarpment: {
    label: 'Escarpment',
    params: {
      ...base, spacing: 3.2, minLen: 10, maxLen: 28, taper: 0.5, rows: 1, rowOffset: 28, rowFalloff: 0.7,
      weight: 0.5, edge: 'double', edgeDash: 12,
    },
    stipple: { enabled: true, density: 0.65, width: 7, side: 'behind' },
  },
  cliff: {
    label: 'Cliff',
    params: {
      ...base, spacing: 2.5, minLen: 2.5, maxLen: 7, taper: 0.3, angleJitter: 2, drift: 4, curve: 0.2, breaks: 0,
      gaps: 0.05, weight: 0.6, edge: 'single', edgeWeight: 2.4,
    },
    stipple: { enabled: false, density: 0.7, width: 6, side: 'behind' },
  },
  knoll: {
    label: 'Knoll (rounded ends)',
    params: {
      ...base, spacing: 3.4, minLen: 10, maxLen: 30, taper: 0.85, rows: 1, rowOffset: 28, rowFalloff: 0.6,
      edge: 'double', edgeDash: 14, roundEnds: true,
    },
    stipple: { enabled: true, density: 0.65, width: 7, side: 'behind' },
  },
}

export function applyHillPreset(o: HillObject, preset: HillPreset): void {
  const def = HILL_PRESETS[preset]
  o.preset = preset
  o.params = { ...def.params }
  o.stipple = { ...def.stipple }
}

export function createHill(preset: HillPreset, points: Pt[], seed: number, index: number): HillObject {
  const def = HILL_PRESETS[preset]
  return {
    id: newId(),
    type: 'Hill',
    name: `${def.label} ${index}`,
    seed,
    preset,
    points,
    smooth: true,
    closed: false,
    downhill: 'left',
    params: { ...def.params },
    stipple: { ...def.stipple },
  }
}
