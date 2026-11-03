import { useStore } from '../store'
import { findObject } from '../model/project'
import type { EndCap, Layer, LineObject, LinePreset } from '../model/types'
import { HillPanel } from './HillPanel'
import { ScatterPanel } from './ScatterPanel'
import { StampPanel } from './StampPanel'
import { BridgePanel } from './BridgePanel'
import { LabelPanel } from './LabelPanel'
import { ArrowPanel } from './ArrowPanel'
import { CompassPanel, ScaleBarPanel } from './MarkPanel'
import { DEFAULT_BANK, LINE_PRESETS, resolveLine } from '../render/svg'
import { newSeed } from '../util/prng'
import { Check, Field, NumField, ToneField } from './controls'

type Params = NonNullable<LineObject['params']>

export function ObjectPanel() {
  const project = useStore((s) => s.project)
  const selection = useStore((s) => s.selection)
  const found = findObject(project, selection)
  if (!found) return <div className="panel-body"><p className="hint">Select an object to edit its properties.</p></div>
  const { object, layer } = found
  switch (object.type) {
    case 'Hill':
      return <HillPanel o={object} layer={layer} />
    case 'Scatter':
      return <ScatterPanel o={object} layer={layer} />
    case 'Stamp':
      return <StampPanel o={object} layer={layer} />
    case 'Bridge':
      return <BridgePanel o={object} layer={layer} />
    case 'Label':
      return <LabelPanel o={object} layer={layer} />
    case 'Arrow':
      return <ArrowPanel o={object} layer={layer} />
    case 'Compass':
      return <CompassPanel o={object} layer={layer} />
    case 'ScaleBar':
      return <ScaleBarPanel o={object} layer={layer} />
    case 'Line':
      return <LinePanel o={object} layer={layer} />
  }
}

function LinePanel({ o, layer }: { o: LineObject; layer: Layer }) {
  const node = useStore((s) => s.node)
  const edit = useStore.getState().edit
  const upd = (fn: (d: LineObject) => void) =>
    edit((draft) => {
      const f = findObject(draft, o.id)
      if (f && f.object.type === 'Line') fn(f.object)
    })
  const setParam = (key: keyof Params, v: number) => upd((d) => { d.params = { ...d.params, [key]: v } })

  const r = resolveLine(o)
  const ribbon = r.kind === 'ribbon'
  const bank = { ...DEFAULT_BANK, ...o.bank }
  const setBank = (patch: Partial<typeof bank>) => upd((d) => { d.bank = { ...bank, ...patch } })
  const capSelect = (value: EndCap | undefined, onChange: (c: EndCap) => void) => (
    <select value={value ?? 'butt'} onChange={(e) => onChange(e.target.value as EndCap)}>
      <option value="butt">Flat</option>
      <option value="round">Round</option>
      <option value="edge">Runs off map</option>
    </select>
  )
  const nodeSel = node !== null && node < o.points.length ? node : null

  return (
    <div className="panel-body">
      <section>
        <h3>Line</h3>
        <Field label="Name">
          <input value={o.name} onChange={(e) => upd((d) => { d.name = e.target.value })} />
        </Field>
        <Field label="Style">
          <select value={o.preset} onChange={(e) => upd((d) => { d.preset = e.target.value as LinePreset; d.params = undefined })}>
            {Object.entries(LINE_PRESETS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </select>
        </Field>
        <Check label="Smooth curve" checked={o.smooth} onChange={(v) => upd((d) => { d.smooth = v })} />
        <Field label="Hand-drawn wobble (0 = clean, 2 = loose)">
          <NumField value={o.wobble ?? 1} min={0} max={3} step={0.1} onChange={(v) => upd((d) => { d.wobble = v })} />
        </Field>

        <h4>Width and weight</h4>
        <div className="row">
          {r.kind === 'single' ? (
            <>
              <Field label="Dash">
                <NumField value={r.dash} min={0} step={0.5} onChange={(v) => setParam('dash', v)} />
              </Field>
              <Field label="Gap">
                <NumField value={r.dashGap} min={0} step={0.5} onChange={(v) => setParam('dashGap', v)} />
              </Field>
            </>
          ) : (
            <Field label="Open width">
              <NumField value={r.gap} min={0.5} step={0.5} onChange={(v) => setParam('gap', v)} />
            </Field>
          )}
          <Field label="Line weight">
            <NumField value={r.lw} min={0.1} step={0.1} onChange={(v) => setParam('lw', v)} />
          </Field>
        </div>
        <Field label="Overall scale ×">
          <NumField value={o.widthScale} min={0.2} max={6} step={0.1} onChange={(v) => upd((d) => { d.widthScale = v })} />
        </Field>
        <button disabled={!o.params} onClick={() => upd((d) => { d.params = undefined })}>Reset to preset</button>

        <h4>Ends</h4>
        <div className="row">
          <Field label="Start">{capSelect(o.startCap, (c) => upd((d) => { d.startCap = c }))}</Field>
          <Field label="End">{capSelect(o.endCap, (c) => upd((d) => { d.endCap = c }))}</Field>
        </div>

        {ribbon && (
          <>
            <h4>Width along the river</h4>
            {nodeSel === null ? (
              <p className="hint">Click a node on the map to set the river’s width there.</p>
            ) : (
              <Field label={`Node ${nodeSel + 1} width ×`}>
                <NumField
                  value={Math.round((o.widths?.[nodeSel] ?? 1) * 100) / 100}
                  min={0.2}
                  max={6}
                  step={0.1}
                  onChange={(v) => upd((d) => {
                    const w = d.widths ?? d.points.map(() => 1)
                    w[nodeSel] = v
                    d.widths = w
                  })}
                />
              </Field>
            )}
            <h4>Banks</h4>
            <Field label="Stipple">
              <select value={bank.stipple} onChange={(e) => setBank({ stipple: e.target.value as typeof bank.stipple })}>
                <option value="none">None</option>
                <option value="left">Left bank</option>
                <option value="right">Right bank</option>
                <option value="both">Both banks</option>
              </select>
            </Field>
            {bank.stipple !== 'none' && (
              <div className="row">
                <Field label="Density">
                  <NumField value={bank.density} min={0.1} max={1} step={0.1} onChange={(v) => setBank({ density: v })} />
                </Field>
                <Field label="Band width">
                  <NumField value={bank.band} min={1} step={0.5} onChange={(v) => setBank({ band: v })} />
                </Field>
              </div>
            )}
            <Check label="Water ripples" checked={o.ripples ?? o.preset === 'river'} onChange={(v) => upd((d) => { d.ripples = v })} />
            <Check label="Flow direction marks" checked={!!o.flow} onChange={(v) => upd((d) => { d.flow = v })} />
          </>
        )}

        <div className="row">
          <Field label="Seed">
            <NumField value={o.seed} step={1} onChange={(v) => upd((d) => { d.seed = Math.round(v) })} />
          </Field>
          <button onClick={() => upd((d) => { d.seed = newSeed() })}>Re-roll</button>
        </div>
        <ToneField
          tone={o.tone}
          onChange={(t) => upd((d) => { d.tone = t })}
          hint="Fills the surface of a road or the water of a river. Single-line styles (track, trail, boundary) have no surface, so it has no effect on them."
        />
        <p className="hint">{o.points.length} nodes · layer “{layer.name}”. Double-click the line to add a node, double-click a node to remove it.</p>
        <button
          className="danger"
          onClick={() => {
            edit((d) => { for (const l of d.layers) l.objects = l.objects.filter((x) => x.id !== o.id) })
            useStore.getState().set({ selection: null })
          }}
        >
          Delete
        </button>
      </section>
    </div>
  )
}
