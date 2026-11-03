import { useStore } from '../store'
import { findObject } from '../model/project'
import { SCATTER_DEFAULTS, SCATTER_PRESETS, isStrokePreset } from '../model/scatter'
import type { Layer, ScatterObject, ScatterParams, ScatterPreset } from '../model/types'
import { newSeed } from '../util/prng'
import { Check, Field, NumField, ToneField, WobbleField } from './controls'

export function ScatterPanel({ o, layer }: { o: ScatterObject; layer: Layer }) {
  const edit = useStore.getState().edit
  const upd = (fn: (d: ScatterObject) => void) =>
    edit((draft) => {
      const f = findObject(draft, o.id)
      if (f && f.object.type === 'Scatter') fn(f.object)
    })
  const P = { ...SCATTER_DEFAULTS, ...o.params }
  const strokes = isStrokePreset(o.preset)
  const num = (key: keyof ScatterParams, label: string, min: number, max?: number, step = 0.1) => (
    <Field label={label}>
      <NumField value={P[key] as number} min={min} max={max} step={step} onChange={(v) => upd((d) => { (d.params[key] as number) = v })} />
    </Field>
  )

  return (
    <div className="panel-body">
      <section>
        <h3>{SCATTER_PRESETS[o.preset].label}</h3>
        <Field label="Name">
          <input value={o.name} onChange={(e) => upd((d) => { d.name = e.target.value })} />
        </Field>
        <Field label="Kind (resets the settings below)">
          <select
            value={o.preset}
            onChange={(e) => upd((d) => { d.preset = e.target.value as ScatterPreset; d.params = { ...SCATTER_PRESETS[d.preset].params } })}
          >
            {Object.entries(SCATTER_PRESETS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </select>
        </Field>
        <button onClick={() => upd((d) => { d.params = { ...SCATTER_PRESETS[d.preset].params } })}>Reset settings to defaults</button>
        <Check
          label="Keep clear of roads, paths and rivers"
          checked={o.params.avoid ?? o.preset !== 'hatch'}
          onChange={(v) => upd((d) => { d.params.avoid = v })}
        />
        {(o.params.avoid ?? o.preset !== 'hatch') && (
          <Field label="Extra clearance">
            <NumField value={o.params.avoidMargin ?? 2} min={0} step={1} onChange={(v) => upd((d) => { d.params.avoidMargin = v })} />
          </Field>
        )}
        <Check label="Curved outline" checked={!!o.smooth} onChange={(v) => upd((d) => { d.smooth = v })} />
        {o.shape === 'brush' && (
          <Field label="Brush radius">
            <NumField value={o.radius} min={2} step={1} onChange={(v) => upd((d) => { d.radius = v })} />
          </Field>
        )}

        <h4>Background</h4>
        <ToneField tone={o.tone} onChange={(t) => upd((d) => { d.tone = t })} hint="Fills the area behind everything in it, with clearings left open." />

        <h4>{strokes ? 'Strokes' : 'Placement'}</h4>
        <div className="row">
          {num('density', 'Density', 0.2, 2, 0.1)}
          {num('spacing', strokes && o.preset === 'hatch' ? 'Line spacing' : 'Min distance', 0.5, undefined, 0.5)}
        </div>
        {o.preset === 'hatch' && (
          <div className="row">
            {num('angle', 'Direction °', -180, 180, 5)}
            {num('length', 'Stroke length', 2, undefined, 1)}
          </div>
        )}
        {o.preset === 'grass' && (
          <div className="row">
            {num('length', 'Tuft height', 1, undefined, 0.5)}
            {num('clump', 'Clumping', 0, 1, 0.05)}
          </div>
        )}
        {strokes && (
          <div className="row">
            {num('weight', 'Stroke weight', 0.1, undefined, 0.05)}
            {num('sizeJitter', 'Variation', 0, 0.6, 0.05)}
          </div>
        )}
        {!strokes && (
          <div className="row">
            {num('scale', 'Size × (2 = standard)', 0.3, 6, 0.1)}
            {num('sizeJitter', 'Size variation', 0, 0.6, 0.05)}
          </div>
        )}
        {!strokes && <p className="hint">Spacing follows Size ×, so a bigger size gives fewer, bigger sprites rather than a crowd.</p>}
        {num('edgeFalloff', 'Thin out at the edge (width)', 0, undefined, 1)}
        {o.preset === 'forest' && (
          <>
            <div className="row">
              {num('mix', 'Deciduous share', 0, 1, 0.05)}
              {num('patches', 'In patches', 0, 1, 0.05)}
            </div>
            {num('inkShare', 'Solid black trees', 0, 1, 0.05)}
          </>
        )}
        {o.preset === 'tufts' && num('clump', 'Clumping', 0, 1, 0.05)}
        {o.preset === 'hatch' ? num('rotateJitter', 'Direction wobble °', 0, 45, 1) : !strokes && num('rotateJitter', 'Random tilt °', 0, 180, 1)}
        {o.preset === 'settlement' && (
          <>
            <Check
              label="Fence round the whole settlement"
              checked={P.fence === 'boundary'}
              onChange={(v) => upd((d) => { d.params.fence = v ? 'boundary' : 'none' })}
            />
            {P.fence === 'boundary' && <p className="hint">The fence follows the outline and leaves a gap wherever a road or river runs through, which makes a gate.</p>}
          </>
        )}
        {o.preset === 'settlement' && (
          <Check label="Line up with nearby roads (plan-view sprites only)" checked={P.alignToRoads} onChange={(v) => upd((d) => { d.params.alignToRoads = v })} />
        )}
        {!strokes && <Check label="Random mirroring" checked={P.flip} onChange={(v) => upd((d) => { d.params.flip = v })} />}

        <h4>Clearings</h4>
        {o.holes.map((_, i) => (
          <div className="row" key={i}>
            <span style={{ flex: 1 }}>Clearing {i + 1}</span>
            <button onClick={() => upd((d) => { d.holes.splice(i, 1) })}>Remove</button>
          </div>
        ))}
        <button
          onClick={() => useStore.getState().set({ tool: 'clearing', clearingFor: o.id })}
        >
          Draw a clearing
        </button>

        <div className="row">
          <Field label="Seed">
            <NumField value={o.seed} step={1} onChange={(v) => upd((d) => { d.seed = Math.round(v) })} />
          </Field>
          <button onClick={() => upd((d) => { d.seed = newSeed() })}>Re-roll</button>
        </div>
        <h4>Look</h4>
        <WobbleField o={o} onChange={(v) => upd((d) => { d.wobble = v })} hint="How loose the placed things are: the lean and stretch of sprites, the bow of grass blades, the wander of hatching and fence rails. 0 is upright and exact." />

        <p className="hint">
          {o.points.length} nodes · layer “{layer.name}”. Drag the outline to move it; double-click the outline to add a node,
          double-click a node to remove it.
        </p>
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
