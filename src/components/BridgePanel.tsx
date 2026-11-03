import { useStore } from '../store'
import { findObject } from '../model/project'
import type { BridgeObject, BridgeVariant, Layer } from '../model/types'
import { newSeed } from '../util/prng'
import { Field, NumField, ToneField, WobbleField } from './controls'

export function BridgePanel({ o, layer }: { o: BridgeObject; layer: Layer }) {
  const edit = useStore.getState().edit
  const upd = (fn: (d: BridgeObject) => void) =>
    edit((draft) => {
      const f = findObject(draft, o.id)
      if (f && f.object.type === 'Bridge') fn(f.object)
    })

  return (
    <div className="panel-body">
      <section>
        <h3>Bridge</h3>
        <Field label="Name">
          <input value={o.name} onChange={(e) => upd((d) => { d.name = e.target.value })} />
        </Field>
        <Field label="Kind">
          <select value={o.variant} onChange={(e) => upd((d) => { d.variant = e.target.value as BridgeVariant })}>
            <option value="stone">Stone</option>
            <option value="wooden">Wooden</option>
            <option value="foot">Footbridge</option>
          </select>
        </Field>
        <div className="row">
          <Field label="Direction °">
            <NumField value={Math.round(o.angle * 10) / 10} step={5} onChange={(v) => upd((d) => { d.angle = v })} />
          </Field>
          <Field label="Span">
            <NumField value={Math.round(o.length * 10) / 10} min={4} step={1} onChange={(v) => upd((d) => { d.length = v })} />
          </Field>
          <Field label="Width">
            <NumField value={Math.round(o.width * 10) / 10} min={1} step={0.5} onChange={(v) => upd((d) => { d.width = v })} />
          </Field>
        </div>
        <div className="row">
          <Field label="Seed">
            <NumField value={o.seed} step={1} onChange={(v) => upd((d) => { d.seed = Math.round(v) })} />
          </Field>
          <button onClick={() => upd((d) => { d.seed = newSeed() })}>Re-roll</button>
        </div>
        <h4>Look</h4>
        <WobbleField o={o} onChange={(v) => upd((d) => { d.wobble = v })} hint="How far the brush lines stray from true." />
        <ToneField tone={o.tone} onChange={(t) => upd((d) => { d.tone = t })} hint="Fills the deck." />

        <p className="hint">
          Layer “{layer.name}”. The span runs along the road and should reach a little past both banks. Drag it to move it. Keep it in a
          layer above both the road and the river so it draws over them.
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
