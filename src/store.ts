import { create } from 'zustand'
import type { BridgeVariant, HillPreset, LabelPreset, LinePreset, Project, Rect, ScatterPreset } from './model/types'
import type { ArrowKind } from './model/annotation'
import { SPRITE_SCALE, onSpritesChanged } from './assets/sprites'
import { DEFAULT_SIZE } from './model/scatter'
import { createProject, defaultNewMap } from './model/project'

export type Tool = 'select' | 'line' | 'hill' | 'scatter' | 'stamp' | 'bridge' | 'label' | 'arrow' | 'marks' | 'clearing' | 'pan'
export type Dialog = 'new' | 'export' | null
export type PanelTab = 'canvas' | 'object' | 'layers'

const STORAGE_KEY = 'mme.project.v1'
const HISTORY_LIMIT = 100

interface State {
  project: Project
  past: Project[]
  future: Project[]
  selection: string | null
  /** index of the selected node of the selected object */
  node: number | null
  tool: Tool
  linePreset: LinePreset
  hillPreset: HillPreset
  scatterPreset: ScatterPreset
  /** area = click a polygon; brush = paint a stroke */
  scatterMode: 'area' | 'brush'
  /** brush radius in (u) */
  brushRadius: number
  /** new scatter areas get curved outlines */
  scatterSmooth: boolean
  stampSprite: string
  /** fence put round newly placed stamps */
  stampFence: 'none' | 'ring' | 'rails'
  /** `auto` picks stone, wooden or foot from the kind of road being carried */
  bridgeVariant: BridgeVariant | 'auto'
  /** point = click to place a straight label; path = click nodes to run text along a path */
  labelMode: 'point' | 'path'
  labelPreset: LabelPreset
  arrowKind: ArrowKind
  markKind: 'arrow' | 'rose' | 'scalebar'
  /** the scatter that a clearing being drawn will be cut from */
  clearingFor: string | null
  /** bumped when sprites load or change, so the map redraws */
  assetsVersion: number
  activeLayerId: string
  activeSection: { col: number; row: number } | null
  snap: boolean
  preview: boolean
  tab: PanelTab
  dialog: Dialog
  /** bump `nonce` to make the view fit `rect` (or the whole canvas when null) */
  focus: { rect: Rect | null; nonce: number }

  /** Mutate a deep copy of the project. History is recorded unless `history: false`. */
  edit: (fn: (draft: Project) => void, opts?: { history?: boolean }) => void
  /** Record the current project as an undo step (call once at the start of a drag). */
  checkpoint: () => void
  undo: () => void
  redo: () => void
  loadProject: (p: Project) => void
  set: (patch: Partial<Pick<State, 'selection' | 'node' | 'tool' | 'linePreset' | 'hillPreset' | 'scatterPreset' | 'scatterMode' | 'brushRadius' | 'scatterSmooth' | 'stampSprite' | 'stampFence' | 'bridgeVariant' | 'labelMode' | 'labelPreset' | 'arrowKind' | 'markKind' | 'clearingFor' | 'activeLayerId' | 'activeSection' | 'snap' | 'preview' | 'tab' | 'dialog'>>) => void
  focusRect: (rect: Rect | null) => void
}

function loadSaved(): Project | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const p = JSON.parse(raw) as Project
    return p.version === 1 && p.layers?.length ? p : null
  } catch {
    return null
  }
}

const saved = loadSaved()
const initial = saved ?? createProject(defaultNewMap)

export const useStore = create<State>((set, get) => ({
  project: initial,
  past: [],
  future: [],
  selection: null,
  node: null,
  tool: 'select',
  linePreset: 'mainRoad',
  hillPreset: 'gentle',
  scatterPreset: 'forest',
  scatterMode: 'area',
  brushRadius: 12 * SPRITE_SCALE * DEFAULT_SIZE,
  scatterSmooth: true,
  stampSprite: 'house-1',
  stampFence: 'none',
  bridgeVariant: 'auto',
  labelMode: 'point',
  labelPreset: 'place',
  arrowKind: 'filled',
  markKind: 'arrow',
  clearingFor: null,
  assetsVersion: 0,
  activeLayerId: initial.layers[0].id,
  activeSection: null,
  snap: false,
  preview: false,
  tab: 'canvas',
  dialog: saved ? null : 'new',
  focus: { rect: null, nonce: 0 },

  edit: (fn, opts) => {
    const { project, past } = get()
    const draft = structuredClone(project)
    fn(draft)
    if (opts?.history === false) set({ project: draft })
    else set({ project: draft, past: [...past, project].slice(-HISTORY_LIMIT), future: [] })
  },

  checkpoint: () => {
    const { project, past } = get()
    set({ past: [...past, project].slice(-HISTORY_LIMIT), future: [] })
  },

  undo: () => {
    const { past, project, future } = get()
    if (!past.length) return
    const prev = past[past.length - 1]
    set({ project: prev, past: past.slice(0, -1), future: [project, ...future], ...validated(prev, get()) })
  },

  redo: () => {
    const { past, project, future } = get()
    if (!future.length) return
    const next = future[0]
    set({ project: next, past: [...past, project], future: future.slice(1), ...validated(next, get()) })
  },

  loadProject: (p) =>
    set((s) => ({
      project: p,
      past: [],
      future: [],
      selection: null,
      node: null,
      activeLayerId: p.layers[0].id,
      activeSection: null,
      focus: { rect: null, nonce: s.focus.nonce + 1 },
    })),

  set: (patch) => set('selection' in patch && !('node' in patch) ? { ...patch, node: null } : patch),
  focusRect: (rect) => set((s) => ({ focus: { rect, nonce: s.focus.nonce + 1 } })),
}))

/** After undo/redo the selection or active layer may no longer exist. */
function validated(p: Project, s: State) {
  const ids = new Set(p.layers.flatMap((l) => l.objects.map((o) => o.id)))
  return {
    selection: s.selection && ids.has(s.selection) ? s.selection : null,
    activeLayerId: p.layers.some((l) => l.id === s.activeLayerId) ? s.activeLayerId : p.layers[0].id,
  }
}

let timer: ReturnType<typeof setTimeout> | undefined
useStore.subscribe((s, prev) => {
  if (s.project === prev.project) return
  clearTimeout(timer)
  timer = setTimeout(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(s.project))
    } catch {
      /* storage full or unavailable: autosave is best effort */
    }
  }, 400)
})

onSpritesChanged(() => useStore.setState((s) => ({ assetsVersion: s.assetsVersion + 1 })))
