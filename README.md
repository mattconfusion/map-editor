# Map Editor

A browser-based editor for making black-and-white, hand-inked style maps (the kind you see in
tactical, fantasy and wargame books) and exporting them as images.

You draw simple control geometry: a crest line, a forest outline, a road centerline. The editor
then generates the detailed ink work for you: hachure strokes on hills, scattered trees, stipple
bands, double-line roads. Everything is seeded, so a map always renders the same way, and a
re-roll gives a fresh variation.

Everything runs in the browser. There is no backend, and your work autosaves to local storage.

## Features

- **Canvas and sections**: rectangle or square canvas with units, DPI and presets. Optional
  dashed section lines (uniform or custom positions) and edge labels such as A1 to C2.
- **Lines**: roads, rivers, paths and boundaries, with double-line rendering and several dash styles.
- **Hills**: hachures generated along a crest line, with presets from gentle hill to cliff, plus
  stipple bands.
- **Forest / scatter**: fills an area, or paints with a brush, using tree sprites. Overlaps are
  occluded correctly, and clearings can be cut out.
- **Stamps**: single sprites such as buildings, tents and forts, with optional fences.
- **Bridges**: placed at road and river crossings.
- **Annotation**: text labels (straight or along a path), arrows, a compass rose and a scale bar.
- **Reference grid**: an optional fine grid.
- **Export**: SVG or PNG, whole map or per section, with a 1-bit option for print.
- **Project files**: save and open JSON, which keeps all objects, seeds and canvas settings editable.
- **Undo/redo** and a preview mode that hides handles and guides.

## Getting started

Requires Node.js 20 or newer.

```bash
npm install
npm run dev       # start the dev server
npm run build     # type-check and build to dist/
npm run preview   # serve the production build locally
npm run lint      # oxlint
```

## Using the editor

Pick a tool on the left (or press its key), click on the canvas to place nodes, then double-click
or press Enter to finish. Press Esc to cancel. Select an object to tune its parameters, seed and
re-roll in the right panel, which also holds the Canvas and Layers tabs.

| Key | Tool | Key | Tool |
|---|---|---|---|
| V | Select | X | Text |
| L | Line | A | Arrow |
| K | Hill | C | Compass / scale |
| S | Forest / scatter | H | Pan |
| T | Stamp | P | Toggle preview |
| B | Bridge | Del | Delete selection |

Undo is Ctrl/Cmd+Z and redo is Ctrl/Cmd+Y.

## Sprites

Trees, buildings and other symbols are SVG sprites. Until you add art for a category, the editor
uses built-in placeholders. To use your own, drop SVGs into `public/assets/` and list them in
`public/assets/assets.json`. In development the folder is re-read every two seconds, so edits show
up live. See [`public/assets/README.md`](public/assets/README.md) for the format.

## Project layout

```
src/
  model/    project data model, types, units, hill and scatter generators
  render/   SVG rendering: hachure, line styles, grid, scatter, text, bridges, annotation
  components/  panels, dialogs and the main map view
  export/   SVG and PNG export
  assets/   sprite loading and placeholders
  store.ts  Zustand store (project state, undo history, autosave)
public/
  assets/   sprite art and manifest
  fonts/    bundled Computer Modern web fonts
```

Built with React, TypeScript, Vite and Zustand. The design plan, including features not yet
built, is in [`monochrome-map-editor-plan.md`](monochrome-map-editor-plan.md).

## Deployment

The site is deployed to GitHub Pages by `.github/workflows/deploy.yml` on every push to `main`.
`vite.config.ts` sets `base: '/map-editor/'`, so change it if the repo name or hosting path changes.
