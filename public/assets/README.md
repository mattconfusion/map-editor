# Sprite assets

Drop final art here and list it in `assets.json`. Until a category has at least one sprite listed,
the editor uses its built-in placeholders for that category. In development the folder is
re-read every two seconds, so saving a file updates the map live.

## Format

Black line art with a **solid white interior** (so overlapping sprites hide each other) and a pure
black outline. SVG only. One file per sprite, with a `viewBox`.

```json
{
  "sprites": [
    {
      "id": "oak-1",
      "category": "trees/deciduous",
      "file": "trees/deciduous/oak-1.svg",
      "name": "Oak",
      "anchor": { "x": 14, "y": 34 },
      "size": 18,
      "weight": 2
    }
  ]
}
```

| Field      | Meaning |
|------------|---------|
| `id`       | Unique id (saved in project files, so keep it stable) |
| `category` | `trees/conifer`, `trees/deciduous`, `tufts`, `buildings`, `outposts`, `symbols` |
| `file`     | Path relative to this folder |
| `anchor`   | Base point in the SVG's own coordinates (defaults to bottom centre). Sprites are sorted back to front by this point. |
| `size`     | Default height on the map, in map line-weight units (about 18 for a tree, 10 for a house; defaults to 16) |
| `weight`   | Relative chance of being picked when scattering (default 1) |
| `inkFile`  | Optional, trees only: a solid-black version of the tree for the "filled" share of a forest. If omitted, white fills in the normal file are turned black automatically. |
| `rotates`  | `true` for plan-view art (buildings, forts) that may be rotated to follow a road. Defaults to `true` for `buildings` and `outposts`, `false` otherwise. For rotating sprites, set `anchor` to the centre. |
