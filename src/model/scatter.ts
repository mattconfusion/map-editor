import type { Pt, ScatterObject, ScatterParams, ScatterPreset, StampObject } from './types'
import { SPRITE_SCALE as S, getSprite } from '../assets/sprites'
import { newId } from '../util/prng'

/** Size × that new areas and stamps start at: twice the base sprite size. Spacing follows it, so density looks the same at any size. */
export const DEFAULT_SIZE = 2

/** Which sprite categories each preset draws from. The second is mixed in by `mix`. Strokes presets use none. */
export const SCATTER_CATEGORIES: Record<ScatterPreset, [string, string?] | []> = {
  forest: ['trees/conifer', 'trees/deciduous'],
  tufts: ['tufts'],
  settlement: ['buildings'],
  grass: [],
  hatch: [],
}

/** Whether a preset draws its own ink strokes rather than placing sprites. */
export const isStrokePreset = (p: ScatterPreset) => p === 'grass' || p === 'hatch'

/** Values for the optional params when a file saved before they existed omits them. */
export const SCATTER_DEFAULTS = { inkShare: 0, angle: 35, length: 12, weight: 0.5, fence: 'none' as 'none' | 'boundary' }

interface PresetDef {
  label: string
  params: ScatterParams
}

const base: ScatterParams = {
  density: 1,
  spacing: 5 * S,
  scale: DEFAULT_SIZE,
  sizeJitter: 0.15,
  edgeFalloff: 14 * S,
  mix: 0.35,
  patches: 0.6,
  clump: 0,
  flip: true,
  rotateJitter: 0,
  alignToRoads: false,
  inkShare: 0,
}

/** Lengths in (u). */
export const SCATTER_PRESETS: Record<ScatterPreset, PresetDef> = {
  forest: { label: 'Forest', params: { ...base, inkShare: 0.22 } },
  tufts: {
    label: 'Grass tufts (sprites)',
    params: { ...base, spacing: 16 * S, sizeJitter: 0.3, edgeFalloff: 0, mix: 0, patches: 0, clump: 0.8, rotateJitter: 12 },
  },
  settlement: {
    label: 'Settlement',
    params: { ...base, spacing: 10 * S, sizeJitter: 0.1, edgeFalloff: 22 * S, mix: 0, patches: 0, rotateJitter: 3, alignToRoads: false },
  },
  grass: {
    label: 'Grass (inked blades)',
    // ink strokes, not sprites, so they keep Size × 1
    params: { ...base, scale: 1, spacing: 7, sizeJitter: 0.35, edgeFalloff: 8, mix: 0, patches: 0, clump: 0.6, length: 5, weight: 0.45 },
  },
  hatch: {
    label: 'Line hatching',
    params: { ...base, scale: 1, spacing: 2.6, sizeJitter: 0.3, edgeFalloff: 6, mix: 0, patches: 0, clump: 0, rotateJitter: 5, angle: 35, length: 14, weight: 0.5 },
  },
}

export function createScatter(
  preset: ScatterPreset,
  shape: ScatterObject['shape'],
  points: Pt[],
  seed: number,
  index: number,
  radius = 12 * S * DEFAULT_SIZE,
  smooth = true,
): ScatterObject {
  return {
    id: newId(),
    type: 'Scatter',
    name: `${SCATTER_PRESETS[preset].label} ${index}`,
    seed,
    preset,
    shape,
    points,
    smooth,
    radius,
    holes: [],
    params: { ...SCATTER_PRESETS[preset].params },
  }
}

export function createStamp(sprite: string, at: Pt, seed: number, index: number): StampObject {
  const outpost = getSprite(sprite)?.category === 'outposts'
  return {
    id: newId(),
    type: 'Stamp',
    name: `${getSprite(sprite)?.name ?? 'Stamp'} ${index}`,
    seed,
    points: [at],
    sprite,
    scale: DEFAULT_SIZE,
    rotation: 0,
    flip: false,
    fence: { enabled: false, radius: (outpost ? 14 : 10) * S * DEFAULT_SIZE },
  }
}
