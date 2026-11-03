import { useStore } from '../store'
import { findObject } from '../model/project'
import { getSprite } from '../assets/sprites'
import type { Layer, StampObject } from '../model/types'
import { Check, Field, NumField, ToneField, WobbleField } from './controls'
import { SpritePicker } from './SpritePicker'

export function StampPanel({ o, layer }: { o: StampObject; layer: Layer }) {
  const edit = useStore.getState().edit
  const upd = (fn: (d: StampObject) => void) =>
    edit((draft) => {
      const f = findObject(draft, o.id)
      if (f && f.object.type === 'Stamp') fn(f.object)
    })
  const sprite = getSprite(o.sprite)

  return (
    <div className="panel-body">
      <section>
        <h3>Stamp</h3>
        <Field label="Name">
          <input value={o.name} onChange={(e) => upd((d) => { d.name = e.target.value })} />
        </Field>
        {!sprite && <p className="warn">Sprite “{o.sprite}” is not in the asset library, so nothing is drawn.</p>}
        <SpritePicker value={o.sprite} onChange={(id) => upd((d) => { d.sprite = id })} />
        <div className="row">
          <Field label="Size × (2 = standard)">
            <NumField value={o.scale} min={0.2} max={10} step={0.1} onChange={(v) => upd((d) => { d.scale = v })} />
          </Field>
          <Field label="Rotation °">
            <NumField value={o.rotation} step={5} onChange={(v) => upd((d) => { d.rotation = v })} />
          </Field>
        </div>
        <Check label="Mirror" checked={o.flip} onChange={(v) => upd((d) => { d.flip = v })} />
        {sprite?.ink && <Check label="Solid black (filled)" checked={!!o.ink} onChange={(v) => upd((d) => { d.ink = v })} />}
        <Field label="Fence">
          <select
            value={o.fence.enabled ? (o.fence.style ?? 'ring') : 'none'}
            onChange={(e) => upd((d) => {
              const v = e.target.value
              d.fence.enabled = v !== 'none'
              if (v !== 'none') d.fence.style = v as 'ring' | 'rails'
            })}
          >
            <option value="none">None</option>
            <option value="ring">Dashed ring</option>
            <option value="rails">Rails (square yard with a gate)</option>
          </select>
        </Field>
        {o.fence.enabled && (
          <Field label={o.fence.style === 'rails' ? 'Yard size (half the side)' : 'Ring radius'}>
            <NumField value={o.fence.radius} min={2} step={1} onChange={(v) => upd((d) => { d.fence.radius = v })} />
          </Field>
        )}
        <h4>Look</h4>
        <WobbleField o={o} onChange={(v) => upd((d) => { d.wobble = v })} hint="Gives the sprite a slight lean and stretch, as on a placed tree. Fences are always a little hand-drawn unless you set this to 0." />
        <ToneField tone={o.tone} onChange={(t) => upd((d) => { d.tone = t })} hint="A patch of ground under the sprite." />

        <p className="hint">Layer “{layer.name}”. Drag to move it. Select the Stamp tool to place more.</p>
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
