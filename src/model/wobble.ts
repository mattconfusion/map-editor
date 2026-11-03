import type { MapObject } from './types'

/**
 * How hand-drawn each kind of object is when its `wobble` has not been set. These are the values the objects
 * have always been drawn with: roads, hills, areas, bridges and the compass and scale bar have a hand, while
 * text, arrows and placed stamps are clean unless you ask otherwise.
 */
export const DEFAULT_WOBBLE: Record<MapObject['type'], number> = {
  Line: 1,
  Hill: 1,
  Scatter: 1,
  Stamp: 0,
  Bridge: 1,
  Label: 0,
  Arrow: 0,
  Compass: 1,
  ScaleBar: 1,
}

export const wobbleOf = (o: MapObject): number => o.wobble ?? DEFAULT_WOBBLE[o.type]
