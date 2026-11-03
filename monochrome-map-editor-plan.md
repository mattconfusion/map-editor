# Plan: Monochrome Tactical Map Editor

## 1. Goal

A web-based editor for creating **black-and-white, hand-inked style maps** like the reference example, and exporting them as images. The user draws simple control geometry (crest lines, forest polygons, road centerlines) and the editor **procedurally generates** the detailed ink work (hachures, scattered trees, stipple bands).

The map starts from a **rectangular or square canvas**, optionally divided into **sections by dashed lines** (the reference map is a 3 × 2 grid: three columns, two rows).

---

## 2. What the reference map tells us

| Element in the map | Visual technique | Editor feature needed |
|---|---|---|
| Hills and ridges | Short strokes perpendicular to a crest line, varying in length and spacing, sometimes nested arcs | Procedural **hachure** tool |
| Crest and base edges | Double line, with a stippled (dotted) band on the flat side | Edge line plus **stipple band** |
| Woods | Dense mix of conifer and deciduous sprites with white fill, overlapping | **Area scatter** with sprites |
| Main road | Thick double line | **Road** tool with styles |
| Secondary road or river | Thin double line, sometimes with dotted banks | **Linear feature** tool |
| Paths and boundaries | Dashed lines | Line style presets |
| Section grid | Long dashed lines crossing the full map, dividing it into sections | **Canvas sections** (see 6.1) |
| Grass tufts | Tiny repeated sprites | **Scatter brush** |
| Buildings | Small outline shapes | **Sprite stamp** and **cluster scatter** |
| North arrow | Arrow with cross-line | **Compass** asset |
| Map border | Thin black frame | **Frame** option |

---

## 3. Core principle: vector model, procedural rendering

- Draw **simple control geometry**; the editor **generates** the detailed strokes with seeded randomness.
- Each object stores a **seed**: exports are reproducible, and a "re-roll" button gives a new variation.
- Resolution independent: export at any size.
- Any generated object can be **baked** into editable strokes for manual touch-ups.

---

## 4. Recommended tech stack

- **Web app**: TypeScript with React.
- **Rendering**: custom scene graph with two renderers: **Canvas 2D** (fast editing preview) and **SVG** (crisp export). Paper.js or Konva are good bases.
- **Geometry**: Paper.js or a small library for splines, offsetting, and polygon clipping (e.g. `clipper-lib`).
- **Randomness**: seeded PRNG (mulberry32 or similar).
- **Export**: SVG directly; PNG via offscreen canvas or `resvg`; PDF via `pdf-lib` or `svg2pdf`.
- **Storage**: JSON project files plus browser autosave.
- Optional later: desktop wrapper (Tauri or Electron).

---

## 5. Data model

```
Project
 ├─ canvas
 │    ├─ shape: "rectangle" | "square"
 │    ├─ width, height, units (px | mm | cm | in)
 │    ├─ dpi, scale (e.g. 1:25000), background
 │    ├─ frame: { enabled, weight, margin }
 │    └─ sections
 │         ├─ columns, rows
 │         ├─ mode: "uniform" | "custom"
 │         ├─ verticalLines[]:   positions (0–1 fractions of width)
 │         ├─ horizontalLines[]: positions (0–1 fractions of height)
 │         ├─ lineStyle: { dash, gap, weight, extendToEdge, inset }
 │         └─ labeling: { enabled, columnScheme, rowScheme, position }
 ├─ assetLibrary: manifest of sprites
 ├─ layers[]: ordered, each hideable/lockable
 │    └─ objects[]: id, type, seed, geometry (points + handles), params
 └─ styleSheet: global stroke weights, spacing defaults
```

Object types: `Hill`, `Slope`, `Forest`, `Settlement`, `Outpost`, `River`, `Road`, `Bridge`, `Path`, `Scatter`, `Label`, `Arrow`, `SectionGrid`, `Compass`, `ScaleBar`, `Stamp`.

---

## 6. Feature specification

### 6.1 Canvas creation and sections (new)

#### 6.1.1 New Map dialog

When creating a project, the user chooses:

| Option | Details |
|---|---|
| **Shape** | **Rectangle** (free width and height) or **Square** (single side value; width and height locked equal) |
| **Orientation** | Landscape or portrait (rectangle only; swaps width and height) |
| **Size** | Custom width × height, or presets (A4, A3, A2, Letter, 1920×1080, 4000×4000, VTT-friendly sizes such as 70 × 50 squares) |
| **Units** | px, mm, cm, in |
| **Resolution** | DPI (72 / 150 / 300 / 600), used for export and for converting physical units to pixels |
| **Aspect ratio lock** | Toggle, useful when resizing a rectangle |
| **Background** | White (default) or transparent |
| **Border frame** | On/off, line weight, inner margin |
| **Map scale** | Optional (e.g. 1:25000); drives the scale bar and real-world grid labels |
| **Sections** | Columns × rows (see below); default 1 × 1 meaning no divisions |

A live preview in the dialog shows the canvas shape and the dashed section lines as the values change.

#### 6.1.2 Changing the canvas later

Canvas properties stay editable from a **Canvas Settings** panel:

- **Resize with anchor:** choose an anchor point (nine-point selector) so the canvas grows or crops from that side or corner. Existing objects keep their position.
- **Resize with scale:** alternatively, scale all content proportionally.
- Warning shown if a resize would crop objects.
- Switching between square and rectangle keeps the longest side by default (configurable).

#### 6.1.3 Section division (dashed lines)

The user defines **how many sections the canvas is split into** by setting **columns** and **rows**.

- **Columns × rows** inputs (minimum 1, maximum e.g. 20 each). Example: 3 columns × 2 rows creates 2 vertical and 1 horizontal dashed line, giving 6 sections, as in the reference map.
- **Uniform mode (default):** lines are spaced evenly.
- **Custom mode:** every line can be dragged to any position. Positions are stored as fractions (0–1), so they survive canvas resizes. A numeric field allows exact entry (in the chosen units), and a **Reset to even** button restores uniform spacing.
- **Line style:** dash length, gap length, weight, and cap style. Presets: *Long dash* (matches the reference), *Short dash*, *Dotted*, *Solid thin*.
- **Extent:** lines either run **edge to edge** (as in the reference) or are **inset** by a configurable margin.
- **Visibility:** section lines are an editable, toggleable layer and render in exports like any other map element. A separate toggle shows them as non-printing guides only.
- **Layer ordering:** by default they render **above terrain and below labels**, with an option to place them on top or beneath everything.
- **Snapping:** optional snap of objects to section lines and section centers.

#### 6.1.4 Section labels (optional)

- Enable labels along the outer edges of the canvas, one per column and per row.
- Schemes: letters (A, B, C), numbers (1, 2, 3), or coordinates computed from map scale.
- Typical combination: letters for columns, numbers for rows, giving cell names such as "B2".
- Placement: top, bottom, left, right, or all four edges. Font and size follow the label presets.

#### 6.1.5 Section-aware tools

- **Section navigator:** click a section name to zoom the view to it.
- **Per-section export:** export the whole map, a single section, or all sections as separate images (named with the section label, e.g. `map_B2.png`), with optional overlap between neighboring tiles.
- **Section guides while drawing:** the active section is subtly highlighted in the editor (never exported).

### 6.2 Hills, slopes and cliffs (hachures)

**Input:** an open or closed spline (the crest line) plus a "downhill side" flag.

**Generation algorithm:**
1. Resample the spline at a base spacing with random jitter.
2. At each sample, compute the normal toward the downhill side.
3. Draw a stroke of length L from a **profile**: tapered at the ends, longer in the middle, with optional noise.
4. Optionally add **multiple rows** (nested arcs like the hills on the left of the reference), each shorter or sparser than the last.
5. Add slight angle jitter and gaps so it feels hand-inked.

**Parameters:** spacing, min/max length, taper, angle jitter, row count, row offset, stroke width, density falloff.

**Presets:** gentle hill, steep hill, escarpment (denser, shorter strokes), cliff (thick edge line with very short ticks), and a rounded end-cap style (like the knoll on the right of the reference).

**Companion elements:**
- **Edge line:** double line along the crest, configurable gap.
- **Stipple band:** random dots along the base using Poisson-disk distribution with density fading outward.

### 6.3 Woods

**Input:** a closed polygon.

1. Scatter points with Poisson-disk sampling (density slider).
2. Pick a sprite per point from the weighted tree set (conifer, deciduous, mixed ratio slider).
3. Random scale (±15%), optional horizontal flip, slight positional jitter.
4. **Y-sort** back to front; render each sprite with white fill so overlaps occlude correctly.
5. Edge behavior: sparser near the boundary; clean cut against roads or rivers via an exclusion mask.

Extras: density gradient, clearings (hole polygons), freehand "paint trees" brush.

### 6.4 Settlements and military outposts

- **Stamp tool:** place one sprite (building, tent, fort, bunker).
- **Cluster tool:** polygon or circle area filled with building sprites using minimum spacing and random rotation, with optional alignment to a nearby road.
- **Outpost presets:** fort sprite surrounded by a dashed or fenced perimeter line.

### 6.5 Rivers

- Spline with width at each control point.
- Rendered as a double line (banks) with optional stipple on one or both banks.
- Optional flow-direction ticks or arrows.
- Tributary merge support for clean confluences.

### 6.6 Roads and paths

- Styles: main (thick double line), secondary (thin double line), track (single dashed line), trail (dotted).
- Per-style parameters: width, line weight, dash pattern.
- **Junction cleaning:** inner lines are removed where roads meet.
- Road ends can have caps or run off the map edge.
- Lines are clipped at the canvas boundary, and stay correct when sections are shown.

### 6.7 Bridges

- Placed manually on a road/river crossing, or **auto-detected** at intersections.
- The bridge cuts the river banks, draws deck lines across the water, and extends slightly past each bank.
- Variants: stone, wooden, footbridge.

### 6.8 Labels

- Font, size, weight, italic, letter-spacing, color (black or white).
- **Straight text** and **text on a path** (river and road names).
- Optional **white halo / knockout** for legibility over hachures and trees.
- Rotation, curve, multi-line.
- Presets: place name, river name (italic, curved), spot height, grid coordinate.

### 6.9 Arrows

- Tools: straight, curved (Bezier), polyline.
- Head styles: simple open, filled, tactical block arrow, double-headed.
- Tail styles: plain, dashed, dotted.
- Editable width, head size, curvature.
- Optional text along the arrow.
- Compass / north arrow stamp and a scale bar generated from the map scale.

### 6.10 Additional grid options

Beyond the section lines in 6.1, an optional **fine reference grid** (regular dashed or dotted lines at a set real-world spacing) can be enabled independently, with coordinate labels along the edges.

---

## 7. Editor UX

- **Left panel:** tool palette (Select, Hill, Slope, Forest, Settlement, River, Road, Bridge, Scatter, Text, Arrow, Eraser).
- **Right panel:** properties of the selected object (generator parameters, seed, re-roll) plus layers list. A **Canvas** tab holds canvas size and section settings.
- **Canvas area:** pan and zoom, rulers, snap toggles, node editing with Bezier handles, draggable section lines (when in custom mode).
- **Top bar:** undo/redo (command pattern), save/load, export.
- **Performance:** regenerate only changed objects, cache results, lower-density preview while dragging.
- **Preview mode:** hides all handles and guides to show the exact export look.

---

## 8. Monochrome enforcement

- The renderer only uses **black and white** (plus optional transparency).
- Export option for **true 1-bit** output (no antialiasing) for print workflows, or normal antialiased output.
- Assets must be black line art with white fill, enabling correct overlap occlusion.

---

## 9. Asset pipeline (for when assets are delivered)

- **Format:** SVG preferred (or high-resolution transparent PNG).
- **Categories:** `trees/conifer`, `trees/deciduous`, `buildings`, `outposts`, `tufts`, `symbols` (compass, etc.).
- **Conventions:** consistent base size, anchor point at the sprite base (for y-sorting), solid white interior, pure black outline.
- **Manifest** (`assets.json`): category, anchor, default scale, random-selection weight per sprite.
- **Hot-reload** of the asset folder in development.

Until the real assets arrive, development uses placeholders (triangle and circle trees, square buildings).

---

## 10. Export

- **Formats:** SVG, PNG (150 / 300 / 600 DPI or custom), PDF.
- **Scope:** full map, selected region, **single section**, **all sections as separate files**, or layer subset.
- **Options:** transparent or white background, 1-bit mode, border frame on/off, section lines on/off.
- **Tiling** for very large maps, with optional overlap.
- **Project file** (JSON) keeps everything editable, including canvas settings, section positions, and seeds.

---

## 11. Development roadmap

| Phase | Deliverable |
|---|---|
| **1. Foundation** | **New Map dialog (rectangle/square, units, DPI)**, **canvas settings and resize**, **section grid with dashed lines (uniform and custom)**, pan/zoom, layers, spline editing, undo/redo, save/load, basic SVG/PNG export |
| **2. Linear features** | Roads, rivers, dashed paths, double-line rendering, junction cleanup |
| **3. Hachure engine** | Hills, slopes, cliffs, stipple bands, parameter controls, presets |
| **4. Sprite system** | Asset loader and manifest, forest scatter, tufts, settlement clusters, stamps |
| **5. Bridges and interactions** | Auto crossing detection, occlusion rules, forest exclusion masks |
| **6. Annotation** | Labels, text on path, arrows, compass, scale bar, **section labels**, fine grid |
| **7. Polish** | 1-bit export, PDF, **per-section export**, presets library, performance tuning, shortcuts |
| **8. Asset integration** | Replace placeholders with final art, tune densities and spacing to match the reference |

---

## 12. Acceptance criteria for the canvas and sections feature

1. The user can create a square canvas by entering a single side length, and a rectangular canvas by entering width and height.
2. The user can set columns and rows, and the dashed lines appear immediately at the correct positions (e.g. 3 × 2 produces 2 vertical and 1 horizontal line).
3. Section lines can be moved individually, and their positions persist after canvas resize and project reload.
4. Dash style, weight, and extent are adjustable and match the reference look with the default preset.
5. Section lines appear in SVG, PNG, and PDF exports and can be switched off.
6. A single section can be exported on its own at full resolution.

---

## 13. Open questions

1. **Platform:** is a browser-based tool fine, or is a desktop app required?
2. **Fonts:** any preferred typeface for labels?
3. **Map scale:** should the editor track real-world scale (scale bar, grid labels), or stay purely visual?
4. **Elevation data:** hand-drawn hills only, or also import contour/heightmap data to auto-generate hachures?
5. **Output use:** print, VTT, or document illustrations? This sets default DPI and export presets.
6. **Maximum canvas size:** is there an upper limit to plan for (for example 8000 × 8000 px)?
