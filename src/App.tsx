import { useEffect, useRef, useState } from 'react'
import { isTypingTarget } from './util/typing'
import { useStore } from './store'
import type { Tool } from './store'
import type { BridgeVariant, HillPreset, LabelPreset, LinePreset, Project, ScatterPreset } from './model/types'
import { ARROW_KINDS, LABEL_PRESETS } from './model/annotation'
import type { ArrowKind } from './model/annotation'
import { addBridgesAtCrossings } from './model/bridges'
import { SCATTER_PRESETS } from './model/scatter'
import { SpritePicker } from './components/SpritePicker'
import { Check, NumField } from './components/controls'
import { HILL_PRESETS } from './model/hills'
import { saveProjectFile } from './export/export'
import { LINE_PRESETS } from './render/svg'
import { MapView } from './components/MapView'
import { NewMapDialog } from './components/NewMapDialog'
import { ExportDialog } from './components/ExportDialog'
import { CanvasPanel } from './components/CanvasPanel'
import { ObjectPanel } from './components/ObjectPanel'
import { LayersPanel } from './components/LayersPanel'

const TOOLS: { id: Tool; label: string; key: string }[] = [
  { id: 'select', label: 'Select', key: 'V' },
  { id: 'line', label: 'Line', key: 'L' },
  { id: 'hill', label: 'Hill', key: 'K' },
  { id: 'scatter', label: 'Forest / scatter', key: 'S' },
  { id: 'stamp', label: 'Stamp', key: 'T' },
  { id: 'bridge', label: 'Bridge', key: 'B' },
  { id: 'label', label: 'Text', key: 'X' },
  { id: 'arrow', label: 'Arrow', key: 'A' },
  { id: 'marks', label: 'Compass / scale', key: 'C' },
  { id: 'pan', label: 'Pan', key: 'H' },
]

function TopBar() {
  const project = useStore((s) => s.project)
  const canUndo = useStore((s) => s.past.length > 0)
  const canRedo = useStore((s) => s.future.length > 0)
  const preview = useStore((s) => s.preview)
  const fileInput = useRef<HTMLInputElement>(null)
  const { set, undo, redo, loadProject } = useStore.getState()

  const open = async (file: File) => {
    try {
      const p = JSON.parse(await file.text()) as Project
      if (p.version !== 1 || !p.canvas || !p.sections || !p.layers?.length) throw new Error('not a map project')
      loadProject(p)
    } catch {
      alert('That file is not a valid map project.')
    }
  }

  return (
    <header className="topbar">
      <strong>{project.name}</strong>
      <button onClick={() => set({ dialog: 'new' })}>New</button>
      <button onClick={() => fileInput.current?.click()}>Open</button>
      <button onClick={() => saveProjectFile(project)}>Save</button>
      <input ref={fileInput} type="file" accept=".json,application/json" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) open(f); e.target.value = '' }} />
      <span className="sep" />
      <button disabled={!canUndo} onClick={undo} title="Undo (Ctrl/Cmd+Z)">Undo</button>
      <button disabled={!canRedo} onClick={redo} title="Redo (Ctrl/Cmd+Shift+Z)">Redo</button>
      <span className="spacer" />
      <button className={preview ? 'on' : ''} onClick={() => set({ preview: !preview })} title="Hide handles and guides (P)">Preview</button>
      <button className="primary" onClick={() => set({ dialog: 'export' })}>Export</button>
    </header>
  )
}

function ToolPalette() {
  const tool = useStore((s) => s.tool)
  const linePreset = useStore((s) => s.linePreset)
  const hillPreset = useStore((s) => s.hillPreset)
  const scatterPreset = useStore((s) => s.scatterPreset)
  const scatterMode = useStore((s) => s.scatterMode)
  const brushRadius = useStore((s) => s.brushRadius)
  const scatterSmooth = useStore((s) => s.scatterSmooth)
  const stampSprite = useStore((s) => s.stampSprite)
  const stampFence = useStore((s) => s.stampFence)
  const bridgeVariant = useStore((s) => s.bridgeVariant)
  const labelMode = useStore((s) => s.labelMode)
  const labelPreset = useStore((s) => s.labelPreset)
  const arrowKind = useStore((s) => s.arrowKind)
  const markKind = useStore((s) => s.markKind)
  const [bridgeNote, setBridgeNote] = useState('')
  const set = useStore.getState().set
  return (
    <nav className="tools">
      {TOOLS.map((t) => (
        <button key={t.id} className={tool === t.id ? 'on' : ''} onClick={() => set({ tool: t.id })} title={`${t.label} (${t.key})`}>
          {t.label}
        </button>
      ))}
      {tool === 'line' && (
        <div className="tool-options">
          <label>Line style</label>
          <select value={linePreset} onChange={(e) => set({ linePreset: e.target.value as LinePreset })}>
            {Object.entries(LINE_PRESETS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </select>
          <p className="hint">Click to place nodes. Double-click or Enter to finish, Esc to cancel.</p>
        </div>
      )}
      {tool === 'scatter' && (
        <div className="tool-options">
          <label>Fill with</label>
          <select value={scatterPreset} onChange={(e) => set({ scatterPreset: e.target.value as ScatterPreset })}>
            {Object.entries(SCATTER_PRESETS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </select>
          <label>Draw as</label>
          <select value={scatterMode} onChange={(e) => set({ scatterMode: e.target.value as 'area' | 'brush' })}>
            <option value="area">Area (click corners)</option>
            <option value="brush">Brush (drag)</option>
          </select>
          <Check label="Curved outline" checked={scatterSmooth} onChange={(v) => set({ scatterSmooth: v })} />
          {scatterMode === 'brush' && (
            <>
              <label>Brush radius</label>
              <NumField value={brushRadius} min={2} step={1} onChange={(v) => set({ brushRadius: v })} />
            </>
          )}
          <p className="hint">
            {scatterMode === 'area'
              ? 'Click the corners of the area. Double-click or Enter to finish, Esc to cancel.'
              : 'Press and drag to paint. Release to fill.'}
          </p>
        </div>
      )}
      {tool === 'label' && (
        <div className="tool-options">
          <label>Style</label>
          <select value={labelPreset} onChange={(e) => set({ labelPreset: e.target.value as LabelPreset })}>
            {Object.entries(LABEL_PRESETS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </select>
          <label>Place as</label>
          <select value={labelMode} onChange={(e) => set({ labelMode: e.target.value as 'point' | 'path' })}>
            <option value="point">Straight (click)</option>
            <option value="path">Along a path (click nodes)</option>
          </select>
          <p className="hint">
            {labelMode === 'point' ? 'Click where the text goes, then type it in the Object tab.' : 'Click the nodes of the path. Double-click or Enter to finish.'}
          </p>
        </div>
      )}
      {tool === 'arrow' && (
        <div className="tool-options">
          <label>Kind</label>
          <select value={arrowKind} onChange={(e) => set({ arrowKind: e.target.value as ArrowKind })}>
            {Object.entries(ARROW_KINDS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </select>
          <p className="hint">Click the nodes, the last one is the head. Double-click or Enter to finish, Esc to cancel.</p>
        </div>
      )}
      {tool === 'marks' && (
        <div className="tool-options">
          <label>Place</label>
          <select value={markKind} onChange={(e) => set({ markKind: e.target.value as 'arrow' | 'rose' | 'scalebar' })}>
            <option value="arrow">North arrow</option>
            <option value="rose">Compass rose</option>
            <option value="scalebar">Scale bar</option>
          </select>
          <p className="hint">Click to place. A scale bar needs a map scale (Canvas tab).</p>
        </div>
      )}
      {tool === 'bridge' && (
        <div className="tool-options">
          <label>Kind</label>
          <select value={bridgeVariant} onChange={(e) => set({ bridgeVariant: e.target.value as BridgeVariant | 'auto' })}>
            <option value="auto">Auto (by road)</option>
            <option value="stone">Stone</option>
            <option value="wooden">Wooden</option>
            <option value="foot">Footbridge</option>
          </select>
          <button
            onClick={() => {
              const variant = bridgeVariant === 'auto' ? undefined : bridgeVariant
              const st = useStore.getState()
              // try it on a copy first, so pressing the button with nothing to add leaves no empty undo step
              const added = addBridgesAtCrossings(structuredClone(st.project), variant)
              if (added) st.edit((d) => void addBridgesAtCrossings(d, variant))
              setBridgeNote(added ? `Added ${added} bridge${added > 1 ? 's' : ''}.` : 'No new crossings to bridge.')
            }}
          >
            Add at all crossings
          </button>
          {bridgeNote && <p className="hint">{bridgeNote}</p>}
          <p className="hint">Circles mark where a road, track or trail crosses a river. Click near one to place a bridge that fits it. Press V or Esc to go back to selecting.</p>
        </div>
      )}
      {tool === 'stamp' && (
        <div className="tool-options">
          <label>Sprite</label>
          <SpritePicker value={stampSprite} onChange={(id) => set({ stampSprite: id })} />
          <label>Fence</label>
          <select value={stampFence} onChange={(e) => set({ stampFence: e.target.value as 'none' | 'ring' | 'rails' })}>
            <option value="none">None</option>
            <option value="ring">Dashed ring</option>
            <option value="rails">Rails (square yard)</option>
          </select>
          <p className="hint">Click to place. Press V or Esc to go back to selecting.</p>
        </div>
      )}
      {tool === 'hill' && (
        <div className="tool-options">
          <label>Hill style</label>
          <select value={hillPreset} onChange={(e) => set({ hillPreset: e.target.value as HillPreset })}>
            {Object.entries(HILL_PRESETS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </select>
          <p className="hint">Draw the crest line. Hachures fall to the left of the direction you draw; flip it in the Object tab. Double-click or Enter to finish.</p>
        </div>
      )}
    </nav>
  )
}

function RightPanel() {
  const tab = useStore((s) => s.tab)
  const set = useStore.getState().set
  return (
    <aside className="right">
      <div className="tabs">
        {(['canvas', 'object', 'layers'] as const).map((t) => (
          <button key={t} className={tab === t ? 'on' : ''} onClick={() => set({ tab: t })}>
            {t[0].toUpperCase() + t.slice(1)}
          </button>
        ))}
      </div>
      {tab === 'canvas' && <CanvasPanel />}
      {tab === 'object' && <ObjectPanel />}
      {tab === 'layers' && <LayersPanel />}
    </aside>
  )
}

export default function App() {
  const dialog = useStore((s) => s.dialog)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target
      if (isTypingTarget(t)) return
      const st = useStore.getState()
      const mod = e.metaKey || e.ctrlKey
      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        if (e.shiftKey) st.redo()
        else st.undo()
      } else if (mod && e.key.toLowerCase() === 'y') {
        e.preventDefault()
        st.redo()
      } else if (!mod && (e.key === 'Delete' || e.key === 'Backspace') && st.selection) {
        e.preventDefault()
        const id = st.selection
        st.edit((d) => { for (const l of d.layers) l.objects = l.objects.filter((o) => o.id !== id) })
        st.set({ selection: null })
      } else if (!mod && !e.altKey) {
        const tool = TOOLS.find((x) => x.key.toLowerCase() === e.key.toLowerCase())
        if (tool) st.set({ tool: tool.id })
        else if (e.key.toLowerCase() === 'p') st.set({ preview: !st.preview })
        else if (e.key === 'Escape') st.set({ selection: null, tool: 'select' })
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  return (
    <div className="app">
      <TopBar />
      <ToolPalette />
      <main>
        <MapView />
      </main>
      <RightPanel />
      {dialog === 'new' && <NewMapDialog />}
      {dialog === 'export' && <ExportDialog />}
    </div>
  )
}
