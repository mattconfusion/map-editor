export type Units = 'px' | 'mm' | 'cm' | 'in'

export interface Pt {
  x: number
  y: number
}

export interface Rect {
  x: number
  y: number
  w: number
  h: number
}

export type Anchor = 'tl' | 't' | 'tr' | 'l' | 'c' | 'r' | 'bl' | 'b' | 'br'

/** Lengths marked "(u)" are multiples of `styleSheet.unit` so line work scales with the canvas. */
export interface SectionLineStyle {
  dash: number // (u)
  gap: number // (u)
  weight: number // (u)
  cap: 'butt' | 'round' | 'square'
  extendToEdge: boolean
  inset: number // (u), used when extendToEdge is false
}

export type LabelScheme = 'letters' | 'numbers'

export interface SectionLabeling {
  enabled: boolean
  columnScheme: LabelScheme
  rowScheme: LabelScheme
  /** tl = columns on top, rows on the left; br = bottom/right; all = every edge */
  position: 'tl' | 'br' | 'all'
  fontSize: number // (u)
}

export interface Sections {
  columns: number
  rows: number
  mode: 'uniform' | 'custom'
  /** fractions of canvas width / height, ascending, length = columns - 1 / rows - 1 */
  vertical: number[]
  horizontal: number[]
  lineStyle: SectionLineStyle
  labeling: SectionLabeling
  /** print = drawn in exports, guide = editor only, off = hidden */
  display: 'print' | 'guide' | 'off'
  zOrder: 'above-terrain' | 'top' | 'bottom'
}

export interface Canvas {
  shape: 'rectangle' | 'square'
  width: number // in `units`
  height: number // in `units`
  units: Units
  dpi: number
  background: 'white' | 'transparent'
  /** denominator of 1:N, or null for a purely visual map */
  scale: number | null
  frame: { enabled: boolean; weight: number; margin: number } // (u)
}

export type LinePreset = 'mainRoad' | 'secondaryRoad' | 'river' | 'track' | 'trail' | 'boundary'

/**
 * Two options every object has. `wobble` is how hand-drawn it is: 0 = perfectly clean, 1 = the usual hand,
 * up to 3 = very loose; when absent, each kind of object uses its own default (see `wobbleOf`). `tone` is an
 * optional grey background behind the object: 0 = black, 1 = white, absent = none. What a background means
 * depends on the object: a road's surface, a label's box, the ground under a stamp, a hill's slope.
 */
export interface Look {
  wobble?: number
  tone?: number
}

/** butt = flat end, round = rounded end, edge = runs off the map (clipped by the canvas) */
export type EndCap = 'butt' | 'round' | 'edge'

export interface LineObject extends Look {
  id: string
  type: 'Line'
  name: string
  seed: number
  preset: LinePreset
  points: Pt[]
  smooth: boolean
  widthScale: number
  /** Per-node width multipliers (ribbon styles such as rivers). Kept in sync with `points`. */
  widths?: number[]
  startCap?: EndCap
  endCap?: EndCap
  /** Absolute overrides of the preset, in (u). `gap` is the open width of double lines. */
  params?: { gap?: number; lw?: number; dash?: number; dashGap?: number }
  /** Stipple on the banks of ribbon styles */
  bank?: { stipple: 'none' | 'left' | 'right' | 'both'; density: number; band: number }
  /** Flow-direction chevrons along the centreline (ribbon styles) */
  flow?: boolean
  /** Water ripple dashes inside the river (default on for rivers) */
  ripples?: boolean
  /** How hand-drawn the line is: 0 = perfectly clean, 1 = preset default, 2 = very loose */
  wobble?: number
}

export type HillPreset = 'gentle' | 'steep' | 'escarpment' | 'cliff' | 'knoll'

/** Lengths are in (u). */
export interface HillParams {
  spacing: number
  minLen: number
  maxLen: number
  /** 0 = strokes keep their length to the ends, 1 = strokes shrink to nothing at the ends */
  taper: number
  /** degrees */
  angleJitter: number
  rows: number
  /** distance between the starts of successive rows */
  rowOffset: number
  /** length and density multiplier applied per extra row (0.3–1) */
  rowFalloff: number
  weight: number
  /** probability (0–1) that a stroke is left out, for a hand-inked feel */
  gaps: number
  edge: 'none' | 'single' | 'double'
  edgeGap: number
  edgeWeight: number
  /** dash length (u) of the outer edge line of a double edge; 0 = solid */
  edgeDash?: number
  /** slow, low-frequency wander of the stroke direction along the crest, in degrees */
  drift?: number
  /** how much strokes bow sideways (0–1) */
  curve?: number
  /** probability (0–1) that a long stroke is broken in two near its tip */
  breaks?: number
  /** strokes fan out around the open ends of the crest, like the knoll in the reference */
  roundEnds: boolean
}

export interface HillObject extends Look {
  id: string
  type: 'Hill'
  name: string
  seed: number
  preset: HillPreset
  points: Pt[]
  smooth: boolean
  closed: boolean
  /** which side of the crest the ground falls away to, relative to the drawing direction */
  downhill: 'left' | 'right'
  params: HillParams
  /** `foot` = beyond the hachures; `behind` = on the flat side of the edge line (default for old files: foot) */
  stipple: { enabled: boolean; density: number; width: number; side?: 'foot' | 'behind' }
  /** optional greyscale background: 0 = black, 1 = white; absent = none. A closed hill fills its inside, an open one the slope band. */
  tone?: number
}

/** forest, tufts and settlement place sprites; grass and hatch draw hand-inked strokes instead */
export type ScatterPreset = 'forest' | 'tufts' | 'settlement' | 'grass' | 'hatch'

/** Lengths are in (u). */
export interface ScatterParams {
  /** multiplies how many sprites are placed (0.2–2) */
  density: number
  /** minimum distance between sprites */
  spacing: number
  /** multiplies each sprite's default size */
  scale: number
  /** random size variation, 0–0.5 */
  sizeJitter: number
  /** width of the band along the edge where sprites thin out */
  edgeFalloff: number
  /** share of the second category (deciduous in a forest), 0–1 */
  mix: number
  /** 0 = categories mixed evenly, 1 = grouped in patches */
  patches: number
  /** 0 = even spread, 1 = gathered in clumps (tufts) */
  clump: number
  flip: boolean
  /** degrees of random rotation around each sprite's base */
  rotateJitter: number
  /** rotate sprites to follow the nearest road or path */
  alignToRoads: boolean
  /** share of trees drawn as solid black silhouettes (0–1) */
  inkShare?: number
  /** grass and hatch: stroke direction in degrees (hatch) */
  angle?: number
  /** grass: tuft height; hatch: stroke length (u) */
  length?: number
  /** grass and hatch: stroke weight (u) */
  weight?: number
  /** settlements: a fence round the whole settlement (anything else, including old files that say `plots`, is no fence) */
  fence?: 'none' | 'boundary'
  /** keep clear of roads, paths and rivers (default on, except for hatching) */
  avoid?: boolean
  /** extra clearance from the edge of a road or river (u) */
  avoidMargin?: number
}

export interface ScatterObject extends Look {
  id: string
  type: 'Scatter'
  name: string
  seed: number
  preset: ScatterPreset
  /** polygon = fill the area; brush = fill a stroke of `radius` around the path */
  shape: 'polygon' | 'brush'
  points: Pt[]
  /** draw the outline (and clearings) as smooth curves instead of straight segments */
  smooth?: boolean
  radius: number // (u), brush only
  /** clearings cut out of the area */
  holes: Pt[][]
  params: ScatterParams
  /** optional greyscale background: 0 = black, 1 = white; absent = none */
  tone?: number
}

export interface StampObject extends Look {
  id: string
  type: 'Stamp'
  name: string
  seed: number
  /** a single node: the sprite's base point */
  points: Pt[]
  sprite: string
  scale: number
  rotation: number
  flip: boolean
  /** draw the solid black version of the sprite, where it has one (trees) */
  ink?: boolean
  /** dashed fence ring around the sprite, for outposts */
  fence: {
    enabled: boolean
    /** `ring` = a dashed circle; `rails` = a square yard of rails and posts with a gate in front (default: ring) */
    style?: 'ring' | 'rails'
    /** ring: its radius; rails: half the side of the yard (u) */
    radius: number
  }
}

export type BridgeVariant = 'stone' | 'wooden' | 'foot'

/** A bridge where a road or path crosses a river. Lengths are in (u). */
export interface BridgeObject extends Look {
  id: string
  type: 'Bridge'
  name: string
  seed: number
  /** a single node: the middle of the span */
  points: Pt[]
  /** direction of the road across the bridge, in degrees */
  angle: number
  /** span along the road, bank to bank plus the overhang at each end */
  length: number
  /** deck width across the road, edge to edge */
  width: number
  variant: BridgeVariant
}

export type LabelPreset = 'place' | 'region' | 'river' | 'height' | 'coord'
export type LabelFont = 'old' | 'serif' | 'sans' | 'mono' | 'cm' | 'cmss' | 'cmtt'

/**
 * Text. One node = a straight label (optionally tilted, bent or on several lines); two or more nodes =
 * text running along a path. Lengths are in (u).
 */
export interface LabelObject extends Look {
  id: string
  type: 'Label'
  name: string
  seed: number
  preset: LabelPreset
  points: Pt[]
  text: string
  font: LabelFont
  size: number
  bold: boolean
  italic: boolean
  caps: boolean
  /** extra space between letters, in em */
  spacing: number
  color: 'black' | 'white'
  /** a knock-out outline in the opposite colour, so the text stays readable over linework */
  halo: boolean
  align: 'start' | 'middle' | 'end'
  /** straight labels: degrees */
  rotation: number
  /** straight labels: -1…1 bends the text into an arc */
  bend: number
  /** path labels: how far the text sits off the path (positive = below) */
  lift: number
  smooth: boolean
}

export type ArrowHead = 'open' | 'filled'

export interface ArrowObject extends Look {
  id: string
  type: 'Arrow'
  name: string
  seed: number
  points: Pt[]
  smooth: boolean
  /** line = a pen line with a head; block = a wide tactical arrow */
  kind: 'line' | 'block'
  head: ArrowHead
  shaft: 'solid' | 'dashed' | 'dotted'
  double: boolean
  /** pen weight (u) */
  width: number
  headSize: number
  /** shaft width of a block arrow (u) */
  bodyWidth: number
  fill: 'white' | 'black'
  /** optional text running along the shaft */
  text: string
}

export interface CompassObject extends Look {
  id: string
  type: 'Compass'
  name: string
  seed: number
  points: Pt[]
  style: 'arrow' | 'rose'
  size: number
  /** where north points, in degrees clockwise from up */
  rotation: number
}

export interface ScaleBarObject extends Look {
  id: string
  type: 'ScaleBar'
  name: string
  seed: number
  /** left end of the bar */
  points: Pt[]
  segments: number
  /** real-world length of one segment, in `unit` */
  segmentValue: number
  unit: RealUnit
  height: number
  fontSize: number
}

export type RealUnit = 'm' | 'km' | 'mi' | 'ft'

/** An optional fine reference grid at a fixed spacing, independent of the section grid. */
export interface GridSettings {
  enabled: boolean
  spacing: number
  /** `canvas` = the canvas's own units; the others need a map scale */
  unit: 'canvas' | RealUnit
  style: 'dashed' | 'dotted' | 'solid' | 'ticks'
  /** (u) */
  weight: number
  labels: boolean
  labelEdges: 'tl' | 'br' | 'all'
  fontSize: number
  order: 'under' | 'over'
}

export type MapObject = LineObject | HillObject | ScatterObject | StampObject | BridgeObject | LabelObject | ArrowObject | CompassObject | ScaleBarObject

export interface Layer {
  id: string
  name: string
  kind: 'terrain' | 'annotation'
  visible: boolean
  locked: boolean
  objects: MapObject[]
}

export interface Project {
  version: 1
  name: string
  canvas: Canvas
  sections: Sections
  layers: Layer[]
  styleSheet: { unit: number }
  grid?: GridSettings
}
