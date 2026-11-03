import { useStore } from '../store'
import { findObject } from '../model/project'
import { HILL_DEFAULTS, HILL_PRESETS, applyHillPreset } from '../model/hills'
import type { HillObject, HillParams, HillPreset, Layer } from '../model/types'
import { newSeed } from '../util/prng'
import { Check, Field, NumField, ToneField, WobbleField } from './controls'

export function HillPanel({ o, layer }: { o: HillObject; layer: Layer }) {
  const edit = useStore.getState().edit
  const upd = (fn: (d: HillObject) => void) =>
    edit((draft) => {
      const f = findObject(draft, o.id)
      if (f && f.object.type === 'Hill') fn(f.object)
    })
  const P = { ...HILL_DEFAULTS, ...o.params }
  const num = (key: keyof HillParams, label: string, min: number, max?: number, step = 0.5) => (
    <Field label={label}>
      <NumField
        value={P[key] as number}
        min={min}
        max={max}
        step={step}
        onChange={(v) => upd((d) => { (d.params[key] as number) = v })}
      />
    </Field>
  )

  return (
    <div className="panel-body">
      <section>
        <h3>Hill</h3>
        <Field label="Name">
          <input value={o.name} onChange={(e) => upd((d) => { d.name = e.target.value })} />
        </Field>
        <Field label="Preset (resets the settings below)">
          <select value={o.preset} onChange={(e) => upd((d) => applyHillPreset(d, e.target.value as HillPreset))}>
            {Object.entries(HILL_PRESETS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </select>
        </Field>
        <div className="row">
          <Field label="Downhill side">
            <select value={o.downhill} onChange={(e) => upd((d) => { d.downhill = e.target.value as 'left' | 'right' })}>
              <option value="left">Left of the line</option>
              <option value="right">Right of the line</option>
            </select>
          </Field>
          <button onClick={() => upd((d) => { d.downhill = d.downhill === 'left' ? 'right' : 'left' })}>Flip</button>
        </div>
        <Check label="Smooth curve" checked={o.smooth} onChange={(v) => upd((d) => { d.smooth = v })} />
        <Check
          label="Closed shape"
          checked={o.closed}
          onChange={(v) => upd((d) => { d.closed = v && d.points.length >= 3 })}
        />

        <h4>Background</h4>
        <ToneField
          tone={o.tone}
          onChange={(t) => upd((d) => { d.tone = t })}
          hint={o.closed ? 'Fills the inside of the shape.' : 'Fills the slope, from the crest out to where the hachures reach.'}
        />

        <h4>Hachures</h4>
        <div className="row">
          {num('spacing', 'Spacing', 0.5, undefined, 0.1)}
          {num('weight', 'Stroke weight', 0.1, undefined, 0.1)}
        </div>
        <div className="row">
          {num('minLen', 'Min length', 0.5)}
          {num('maxLen', 'Max length', 0.5)}
        </div>
        <div className="row">
          {num('taper', 'Taper (0–1)', 0, 1, 0.05)}
          {num('angleJitter', 'Angle jitter °', 0, 45, 1)}
        </div>
        <div className="row">
          {num('drift', 'Direction drift °', 0, 45, 1)}
          {num('curve', 'Bow (0–1)', 0, 1, 0.05)}
        </div>
        <div className="row">
          {num('breaks', 'Broken (0–1)', 0, 1, 0.05)}
          {num('rows', 'Rows', 1, 5, 1)}
          {num('rowOffset', 'Row offset', 0, undefined, 0.5)}
        </div>
        <div className="row">
          {num('rowFalloff', 'Row falloff', 0.3, 1, 0.05)}
          {num('gaps', 'Gaps (0–1)', 0, 0.6, 0.02)}
        </div>
        {!o.closed && (
          <Check label="Rounded ends (fan around the tips)" checked={P.roundEnds} onChange={(v) => upd((d) => { d.params.roundEnds = v })} />
        )}

        <h4>Edge line</h4>
        <Field label="Style">
          <select value={P.edge} onChange={(e) => upd((d) => { d.params.edge = e.target.value as HillParams['edge'] })}>
            <option value="none">None</option>
            <option value="single">Single</option>
            <option value="double">Double</option>
          </select>
        </Field>
        {P.edge !== 'none' && (
          <div className="row">
            {P.edge === 'double' && num('edgeGap', 'Gap', 0.4, undefined, 0.2)}
            {num('edgeWeight', 'Weight', 0.1, undefined, 0.1)}
          </div>
        )}
        {P.edge === 'double' && <div className="row">{num('edgeDash', 'Outer line dash (0 = solid)', 0, undefined, 1)}</div>}

        <h4>Stipple band</h4>
        <Check label="Stipple at the base" checked={o.stipple.enabled} onChange={(v) => upd((d) => { d.stipple.enabled = v })} />
        {o.stipple.enabled && (
          <Field label="Position">
            <select value={o.stipple.side ?? 'foot'} onChange={(e) => upd((d) => { d.stipple.side = e.target.value as 'foot' | 'behind' })}>
              <option value="behind">Behind the edge line (flat side)</option>
              <option value="foot">Beyond the hachures</option>
            </select>
          </Field>
        )}
        {o.stipple.enabled && (
          <div className="row">
            <Field label="Density">
              <NumField value={o.stipple.density} min={0.1} max={1.5} step={0.1} onChange={(v) => upd((d) => { d.stipple.density = v })} />
            </Field>
            <Field label="Band width">
              <NumField value={o.stipple.width} min={1} step={0.5} onChange={(v) => upd((d) => { d.stipple.width = v })} />
            </Field>
          </div>
        )}

        <div className="row">
          <Field label="Seed">
            <NumField value={o.seed} step={1} onChange={(v) => upd((d) => { d.seed = Math.round(v) })} />
          </Field>
          <button onClick={() => upd((d) => { d.seed = newSeed() })}>Re-roll</button>
        </div>
        <h4>Look</h4>
        <WobbleField o={o} onChange={(v) => upd((d) => { d.wobble = v })} hint="Loosens or tightens the strokes: how much they bow, drift and start off the crest line. 0 gives ruler-straight hachures." />

        <p className="hint">{o.points.length} nodes · layer “{layer.name}”. Double-click the crest to add a node, double-click a node to remove it.</p>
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
