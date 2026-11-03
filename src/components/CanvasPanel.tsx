import { useState } from 'react'
import { useStore } from '../store'
import { SECTION_PRESETS, canvasPx, cropCount, resetEven, resizeCanvas, sectionName, sectionRect, setGrid, exceedsLimit } from '../model/project'
import type { Anchor, LabelScheme, Sections, Units } from '../model/types'
import { fromPx, round, toPx } from '../model/units'
import { Check, Field, NumField } from './controls'
import { DEFAULT_GRID } from '../model/annotation'
import type { GridSettings } from '../model/types'

const ANCHORS: Anchor[] = ['tl', 't', 'tr', 'l', 'c', 'r', 'bl', 'b', 'br']

function SizeSection() {
  const project = useStore((s) => s.project)
  const c = project.canvas
  const [draft, setDraft] = useState({ width: c.width, height: c.height, shape: c.shape })
  const [anchor, setAnchor] = useState<Anchor>('c')
  const [mode, setMode] = useState<'anchor' | 'scale'>('anchor')
  const [keepLongest, setKeepLongest] = useState(true)

  // keep the draft in sync when the canvas changes elsewhere (undo, load, new map)
  const sig = `${c.width}|${c.height}|${c.units}|${c.shape}`
  const [seen, setSeen] = useState(sig)
  if (seen !== sig) {
    setSeen(sig)
    setDraft({ width: c.width, height: c.height, shape: c.shape })
  }

  const square = draft.shape === 'square'
  const next = { ...c, width: draft.width, height: square ? draft.width : draft.height }
  const { w: newW, h: newH } = canvasPx(next)
  const changed = next.width !== c.width || next.height !== c.height || draft.shape !== c.shape
  const crop = mode === 'anchor' && changed ? cropCount(project, newW, newH, anchor) : 0
  const tooBig = exceedsLimit(next)

  const setShape = (shape: 'rectangle' | 'square') => {
    if (shape === 'square') {
      const side = keepLongest ? Math.max(draft.width, draft.height) : Math.min(draft.width, draft.height)
      setDraft({ shape, width: side, height: side })
    } else setDraft({ ...draft, shape })
  }

  const apply = () => {
    useStore.getState().edit((d) => {
      resizeCanvas(d, next.width, next.height, c.units, mode, anchor)
      d.canvas.shape = draft.shape
    })
    useStore.getState().focusRect(null)
  }

  const changeUnits = (units: Units) =>
    useStore.getState().edit((d) => {
      const px = canvasPx(d.canvas)
      d.canvas.units = units
      d.canvas.width = round(fromPx(px.w, units, d.canvas.dpi), 3)
      d.canvas.height = round(fromPx(px.h, units, d.canvas.dpi), 3)
    })

  return (
    <section>
      <h3>Size</h3>
      <Field label="Shape">
        <select value={draft.shape} onChange={(e) => setShape(e.target.value as 'rectangle' | 'square')}>
          <option value="rectangle">Rectangle</option>
          <option value="square">Square</option>
        </select>
      </Field>
      {draft.shape === 'square' && <Check label="Keep longest side when switching" checked={keepLongest} onChange={setKeepLongest} />}
      <div className="row">
        <Field label={square ? 'Side' : 'Width'}>
          <NumField value={draft.width} min={1} onChange={(width) => setDraft({ ...draft, width, height: square ? width : draft.height })} />
        </Field>
        {!square && (
          <Field label="Height">
            <NumField value={draft.height} min={1} onChange={(height) => setDraft({ ...draft, height })} />
          </Field>
        )}
        <Field label="Units">
          <select value={c.units} onChange={(e) => changeUnits(e.target.value as Units)}>
            <option>px</option>
            <option>mm</option>
            <option>cm</option>
            <option>in</option>
          </select>
        </Field>
      </div>
      <p className="hint">{Math.round(newW)} × {Math.round(newH)} px at {c.dpi} DPI</p>
      <Field label="Resize mode">
        <select value={mode} onChange={(e) => setMode(e.target.value as 'anchor' | 'scale')}>
          <option value="anchor">Anchor (grow or crop from a side)</option>
          <option value="scale">Scale all content</option>
        </select>
      </Field>
      {mode === 'anchor' && (
        <div className="anchor-grid" role="group" aria-label="Resize anchor">
          {ANCHORS.map((a) => (
            <button key={a} className={a === anchor ? 'on' : ''} onClick={() => setAnchor(a)} aria-label={`Anchor ${a}`} />
          ))}
        </div>
      )}
      {crop > 0 && <p className="warn">{crop} object{crop > 1 ? 's' : ''} would extend past the canvas.</p>}
      {tooBig && <p className="warn">Exceeds 16000 px on the longest side.</p>}
      <button disabled={!changed || tooBig} onClick={apply}>Apply size</button>
      <div className="row">
        <Field label="DPI">
          <select value={c.dpi} onChange={(e) => useStore.getState().edit((d) => { d.canvas.dpi = Number(e.target.value) })}>
            {[72, 150, 300, 600].map((v) => <option key={v}>{v}</option>)}
          </select>
        </Field>
        <Field label="Background">
          <select value={c.background} onChange={(e) => useStore.getState().edit((d) => { d.canvas.background = e.target.value as 'white' | 'transparent' })}>
            <option value="white">White</option>
            <option value="transparent">Transparent</option>
          </select>
        </Field>
      </div>
      <Field label="Map scale 1 :">
        <input
          type="number"
          placeholder="none"
          value={c.scale ?? ''}
          onChange={(e) => useStore.getState().edit((d) => { d.canvas.scale = e.target.value ? Number(e.target.value) : null })}
        />
      </Field>
      <Check label="Border frame" checked={c.frame.enabled} onChange={(v) => useStore.getState().edit((d) => { d.canvas.frame.enabled = v })} />
      {c.frame.enabled && (
        <div className="row">
          <Field label="Weight">
            <NumField value={c.frame.weight} min={0.1} step={0.5} onChange={(v) => useStore.getState().edit((d) => { d.canvas.frame.weight = v })} />
          </Field>
          <Field label="Margin">
            <NumField value={c.frame.margin} min={0} step={0.5} onChange={(v) => useStore.getState().edit((d) => { d.canvas.frame.margin = v })} />
          </Field>
        </div>
      )}
    </section>
  )
}

function SectionsSection() {
  const project = useStore((s) => s.project)
  const activeSection = useStore((s) => s.activeSection)
  const snap = useStore((s) => s.snap)
  const s = project.sections
  const c = project.canvas
  const { w, h } = canvasPx(c)
  const edit = useStore.getState().edit
  const ls = s.lineStyle
  const upd = (fn: (d: Sections) => void) => edit((d) => fn(d.sections))
  const presetName = Object.entries(SECTION_PRESETS).find(
    ([, p]) => p.dash === ls.dash && p.gap === ls.gap && p.weight === ls.weight && p.cap === ls.cap,
  )?.[0]

  const goto = (col: number, row: number) => {
    const st = useStore.getState()
    st.set({ activeSection: { col, row } })
    st.focusRect(sectionRect(project, col, row))
  }

  return (
    <section>
      <h3>Sections</h3>
      <div className="row">
        <Field label="Columns">
          <NumField value={s.columns} min={1} max={20} step={1} onChange={(v) => edit((d) => setGrid(d, Math.round(v), d.sections.rows))} />
        </Field>
        <Field label="Rows">
          <NumField value={s.rows} min={1} max={20} step={1} onChange={(v) => edit((d) => setGrid(d, d.sections.columns, Math.round(v)))} />
        </Field>
      </div>
      <Field label="Spacing">
        <select value={s.mode} onChange={(e) => upd((d) => { d.mode = e.target.value as Sections['mode'] })}>
          <option value="uniform">Uniform</option>
          <option value="custom">Custom (drag lines)</option>
        </select>
      </Field>
      {s.mode === 'custom' && (
        <>
          {s.vertical.map((v, i) => (
            <Field key={`v${i}`} label={`Vertical ${i + 1} (${c.units})`}>
              <NumField
                value={round(fromPx(v * w, c.units, c.dpi), 2)}
                min={0}
                onChange={(val) => upd((d) => {
                  const lo = (d.vertical[i - 1] ?? 0) + 0.01
                  const hi = (d.vertical[i + 1] ?? 1) - 0.01
                  d.vertical[i] = Math.min(hi, Math.max(lo, toPx(val, c.units, c.dpi) / w))
                })}
              />
            </Field>
          ))}
          {s.horizontal.map((v, i) => (
            <Field key={`h${i}`} label={`Horizontal ${i + 1} (${c.units})`}>
              <NumField
                value={round(fromPx(v * h, c.units, c.dpi), 2)}
                min={0}
                onChange={(val) => upd((d) => {
                  const lo = (d.horizontal[i - 1] ?? 0) + 0.01
                  const hi = (d.horizontal[i + 1] ?? 1) - 0.01
                  d.horizontal[i] = Math.min(hi, Math.max(lo, toPx(val, c.units, c.dpi) / h))
                })}
              />
            </Field>
          ))}
          <button onClick={() => edit(resetEven)}>Reset to even</button>
        </>
      )}

      <h4>Line style</h4>
      <Field label="Preset">
        <select
          value={presetName ?? ''}
          onChange={(e) => upd((d) => { d.lineStyle = { ...SECTION_PRESETS[e.target.value], extendToEdge: d.lineStyle.extendToEdge, inset: d.lineStyle.inset } })}
        >
          {!presetName && <option value="">Custom</option>}
          {Object.keys(SECTION_PRESETS).map((k) => <option key={k}>{k}</option>)}
        </select>
      </Field>
      <div className="row">
        <Field label="Dash">
          <NumField value={ls.dash} min={0} step={0.5} onChange={(v) => upd((d) => { d.lineStyle.dash = v })} />
        </Field>
        <Field label="Gap">
          <NumField value={ls.gap} min={0} step={0.5} onChange={(v) => upd((d) => { d.lineStyle.gap = v })} />
        </Field>
        <Field label="Weight">
          <NumField value={ls.weight} min={0.1} step={0.1} onChange={(v) => upd((d) => { d.lineStyle.weight = v })} />
        </Field>
      </div>
      <Field label="Cap">
        <select value={ls.cap} onChange={(e) => upd((d) => { d.lineStyle.cap = e.target.value as Sections['lineStyle']['cap'] })}>
          <option>butt</option>
          <option>round</option>
          <option>square</option>
        </select>
      </Field>
      <Check label="Run edge to edge" checked={ls.extendToEdge} onChange={(v) => upd((d) => { d.lineStyle.extendToEdge = v })} />
      {!ls.extendToEdge && (
        <Field label="Inset">
          <NumField value={ls.inset} min={0} step={1} onChange={(v) => upd((d) => { d.lineStyle.inset = v })} />
        </Field>
      )}
      <Field label="Visibility">
        <select value={s.display} onChange={(e) => upd((d) => { d.display = e.target.value as Sections['display'] })}>
          <option value="print">Shown and exported</option>
          <option value="guide">Guides only (not exported)</option>
          <option value="off">Hidden</option>
        </select>
      </Field>
      <Field label="Layer order">
        <select value={s.zOrder} onChange={(e) => upd((d) => { d.zOrder = e.target.value as Sections['zOrder'] })}>
          <option value="above-terrain">Above terrain</option>
          <option value="top">On top of everything</option>
          <option value="bottom">Beneath everything</option>
        </select>
      </Field>
      <Check label="Snap to section lines and centers" checked={snap} onChange={(v) => useStore.getState().set({ snap: v })} />

      <h4>Labels</h4>
      <Check label="Show section labels" checked={s.labeling.enabled} onChange={(v) => upd((d) => { d.labeling.enabled = v })} />
      {s.labeling.enabled && (
        <>
          <div className="row">
            <Field label="Columns">
              <select value={s.labeling.columnScheme} onChange={(e) => upd((d) => { d.labeling.columnScheme = e.target.value as LabelScheme })}>
                <option value="letters">A, B, C</option>
                <option value="numbers">1, 2, 3</option>
              </select>
            </Field>
            <Field label="Rows">
              <select value={s.labeling.rowScheme} onChange={(e) => upd((d) => { d.labeling.rowScheme = e.target.value as LabelScheme })}>
                <option value="numbers">1, 2, 3</option>
                <option value="letters">A, B, C</option>
              </select>
            </Field>
          </div>
          <div className="row">
            <Field label="Edges">
              <select value={s.labeling.position} onChange={(e) => upd((d) => { d.labeling.position = e.target.value as Sections['labeling']['position'] })}>
                <option value="tl">Top and left</option>
                <option value="br">Bottom and right</option>
                <option value="all">All four</option>
              </select>
            </Field>
            <Field label="Size">
              <NumField value={s.labeling.fontSize} min={2} step={1} onChange={(v) => upd((d) => { d.labeling.fontSize = v })} />
            </Field>
          </div>
        </>
      )}

      {s.columns * s.rows > 1 && (
        <>
          <h4>Navigator</h4>
          <div className="navigator" style={{ gridTemplateColumns: `repeat(${s.columns}, 1fr)` }}>
            {Array.from({ length: s.rows }, (_, r) =>
              Array.from({ length: s.columns }, (_, col) => (
                <button
                  key={`${col}-${r}`}
                  className={activeSection?.col === col && activeSection.row === r ? 'on' : ''}
                  onClick={() => goto(col, r)}
                >
                  {sectionName(project, col, r)}
                </button>
              )),
            )}
          </div>
          <button onClick={() => { useStore.getState().set({ activeSection: null }); useStore.getState().focusRect(null) }}>Show whole map</button>
        </>
      )}
    </section>
  )
}

function GridSection() {
  const project = useStore((s) => s.project)
  const g = project.grid
  const hasScale = !!project.canvas.scale
  const edit = useStore.getState().edit
  const upd = (fn: (d: GridSettings) => void) => edit((d) => { d.grid = d.grid ?? { ...DEFAULT_GRID, enabled: false }; fn(d.grid) })
  return (
    <section>
      <h3>Reference grid</h3>
      <Check label="Show a fine grid" checked={!!g?.enabled} onChange={(v) => upd((d) => { d.enabled = v; if (v && !hasScale && d.unit !== 'canvas') { d.unit = 'canvas'; d.spacing = 50 } })} />
      {g?.enabled && (
        <>
          <div className="row">
            <Field label="Spacing">
              <NumField value={g.spacing} min={0.1} step={g.unit === 'canvas' ? 10 : 50} onChange={(v) => upd((d) => { d.spacing = v })} />
            </Field>
            <Field label="Unit">
              <select value={g.unit} onChange={(e) => upd((d) => { d.unit = e.target.value as GridSettings['unit'] })}>
                <option value="canvas">{project.canvas.units} (canvas)</option>
                <option value="m" disabled={!hasScale}>m</option>
                <option value="km" disabled={!hasScale}>km</option>
                <option value="mi" disabled={!hasScale}>mi</option>
                <option value="ft" disabled={!hasScale}>ft</option>
              </select>
            </Field>
          </div>
          {!hasScale && <p className="hint">Real-world units need a map scale. Set “Map scale 1 :” above.</p>}
          <div className="row">
            <Field label="Style">
              <select value={g.style} onChange={(e) => upd((d) => { d.style = e.target.value as GridSettings['style'] })}>
                <option value="dashed">Dashed</option>
                <option value="dotted">Dotted</option>
                <option value="solid">Solid</option>
                <option value="ticks">Crosses</option>
              </select>
            </Field>
            <Field label="Weight">
              <NumField value={g.weight} min={0.1} step={0.1} onChange={(v) => upd((d) => { d.weight = v })} />
            </Field>
          </div>
          <Field label="Layer order">
            <select value={g.order} onChange={(e) => upd((d) => { d.order = e.target.value as GridSettings['order'] })}>
              <option value="under">Under the map</option>
              <option value="over">Over the map</option>
            </select>
          </Field>
          <Check label="Coordinate labels" checked={g.labels} onChange={(v) => upd((d) => { d.labels = v })} />
          {g.labels && (
            <div className="row">
              <Field label="Edges">
                <select value={g.labelEdges} onChange={(e) => upd((d) => { d.labelEdges = e.target.value as GridSettings['labelEdges'] })}>
                  <option value="tl">Top and left</option>
                  <option value="br">Bottom and right</option>
                  <option value="all">All four</option>
                </select>
              </Field>
              <Field label="Size">
                <NumField value={g.fontSize} min={1} step={0.5} onChange={(v) => upd((d) => { d.fontSize = v })} />
              </Field>
            </div>
          )}
        </>
      )}
    </section>
  )
}

export function CanvasPanel() {
  return (
    <div className="panel-body">
      <SizeSection />
      <SectionsSection />
      <GridSection />
    </div>
  )
}
