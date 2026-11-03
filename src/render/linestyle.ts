import type { LineObject, LinePreset } from '../model/types'

/**
 * double = constant-width casing drawn as strokes (roads)
 * ribbon = variable-width casing drawn as polygons (rivers)
 * single = one line, optionally dashed
 */
type LineStyle =
  | { kind: 'double' | 'ribbon'; gap: number; lw: number; wobble: number }
  | { kind: 'single'; lw: number; dash: number; gap: number; round: boolean; wobble: number }

/**
 * Weights and dashes in (u). The presets are deliberately different in character so they read at a
 * glance: a heavy main road, a fine secondary road, a wide wavy river with ripples, and three
 * distinct broken lines.
 */
export const LINE_PRESETS: Record<LinePreset, { label: string; style: LineStyle }> = {
  mainRoad: { label: 'Main road', style: { kind: 'double', gap: 3.6, lw: 1.7, wobble: 0.8 } },
  secondaryRoad: { label: 'Secondary road', style: { kind: 'double', gap: 2, lw: 0.75, wobble: 1 } },
  river: { label: 'River', style: { kind: 'ribbon', gap: 4.5, lw: 0.7, wobble: 1.6 } },
  track: { label: 'Track (dashed)', style: { kind: 'single', lw: 1.1, dash: 6, gap: 4, round: false, wobble: 1 } },
  trail: { label: 'Trail (dotted)', style: { kind: 'single', lw: 1.3, dash: 0.1, gap: 3.6, round: true, wobble: 1 } },
  boundary: { label: 'Boundary (dash-dot)', style: { kind: 'single', lw: 1, dash: 10, gap: 3.5, round: false, wobble: 0.7 } },
}

export const DEFAULT_BANK = { stipple: 'none', density: 0.7, band: 5 } as const

/** Preset values with the object's overrides applied; widthScale is applied by the renderer. */
export function resolveLine(o: LineObject) {
  const s = LINE_PRESETS[o.preset].style
  const p = o.params ?? {}
  const wobble = s.wobble * (o.wobble ?? 1)
  return s.kind === 'single'
    ? { kind: s.kind, lw: p.lw ?? s.lw, dash: p.dash ?? s.dash, dashGap: p.dashGap ?? s.gap, round: s.round, gap: 0, wobble }
    : { kind: s.kind, lw: p.lw ?? s.lw, gap: p.gap ?? s.gap, dash: 0, dashGap: 0, round: false, wobble }
}
