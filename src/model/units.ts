import type { RealUnit, Units } from './types'

export const MAX_PX = 16000

export function pxPerUnit(units: Units, dpi: number): number {
  switch (units) {
    case 'px':
      return 1
    case 'in':
      return dpi
    case 'mm':
      return dpi / 25.4
    case 'cm':
      return dpi / 2.54
  }
}

export const toPx = (v: number, units: Units, dpi: number) => v * pxPerUnit(units, dpi)
export const fromPx = (px: number, units: Units, dpi: number) => px / pxPerUnit(units, dpi)

/** Metres in each real-world unit. */
export const REAL_UNIT_M: Record<RealUnit, number> = { m: 1, km: 1000, mi: 1609.344, ft: 0.3048 }

/** Real-world metres covered by one canvas pixel, or null when the map has no scale. */
export function metersPerPx(canvas: { scale: number | null; dpi: number }): number | null {
  return canvas.scale ? (((25.4 / canvas.dpi) * canvas.scale) / 1000) : null
}

export const round = (v: number, digits = 2) => {
  const f = 10 ** digits
  return Math.round(v * f) / f
}

export interface SizePreset {
  label: string
  width: number
  height: number
  units: Units
  dpi?: number
}

/** Presets are landscape; orientation is applied afterwards. */
export const SIZE_PRESETS: SizePreset[] = [
  { label: 'A4', width: 297, height: 210, units: 'mm', dpi: 150 },
  { label: 'A3', width: 420, height: 297, units: 'mm', dpi: 150 },
  { label: 'A2', width: 594, height: 420, units: 'mm', dpi: 150 },
  { label: 'Letter', width: 11, height: 8.5, units: 'in', dpi: 150 },
  { label: '1920 × 1080', width: 1920, height: 1080, units: 'px' },
  { label: '4000 × 4000', width: 4000, height: 4000, units: 'px' },
  { label: 'VTT 70 × 50 squares', width: 4900, height: 3500, units: 'px' },
]
