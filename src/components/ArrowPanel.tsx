import { useStore } from '../store'
import { findObject } from '../model/project'
import type { ArrowObject, Layer } from '../model/types'
import { Check, Field, NumField, ToneField, WobbleField } from './controls'

export function ArrowPanel({ o, layer }: { o: ArrowObject; layer: Layer }) {
  const edit = useStore.getState().edit
  const upd = (fn: (d: ArrowObject) => void) =>
    edit((draft) => {
      const f = findObject(draft, o.id)
      if (f && f.object.type === 'Arrow') fn(f.object)
    })
  const block = o.kind === 'block'

  return (
    <div className="panel-body">
      <section>
        <h3>Arrow</h3>
        <Field label="Name">
          <input value={o.name} onChange={(e) => upd((d) => { d.name = e.target.value })} />
        </Field>
        <Field label="Type">
          <select value={o.kind} onChange={(e) => upd((d) => { d.kind = e.target.value as ArrowObject['kind'] })}>
            <option value="line">Line arrow</option>
            <option value="block">Tactical block arrow</option>
          </select>
        </Field>
        {block ? (
          <>
            <div className="row">
              <Field label="Body width">
                <NumField value={o.bodyWidth} min={1} step={0.5} onChange={(v) => upd((d) => { d.bodyWidth = v })} />
              </Field>
              <Field label="Head length">
                <NumField value={o.headSize} min={2} step={0.5} onChange={(v) => upd((d) => { d.headSize = v })} />
              </Field>
            </div>
            <Field label="Fill">
              <select value={o.fill} onChange={(e) => upd((d) => { d.fill = e.target.value as ArrowObject['fill'] })}>
                <option value="white">White</option>
                <option value="black">Black</option>
              </select>
            </Field>
          </>
        ) : (
          <>
            <div className="row">
              <Field label="Head">
                <select value={o.head} onChange={(e) => upd((d) => { d.head = e.target.value as ArrowObject['head'] })}>
                  <option value="open">Open</option>
                  <option value="filled">Filled</option>
                </select>
              </Field>
              <Field label="Shaft">
                <select value={o.shaft} onChange={(e) => upd((d) => { d.shaft = e.target.value as ArrowObject['shaft'] })}>
                  <option value="solid">Solid</option>
                  <option value="dashed">Dashed</option>
                  <option value="dotted">Dotted</option>
                </select>
              </Field>
            </div>
            <div className="row">
              <Field label="Line weight">
                <NumField value={o.width} min={0.3} step={0.1} onChange={(v) => upd((d) => { d.width = v })} />
              </Field>
              <Field label="Head size">
                <NumField value={o.headSize} min={2} step={0.5} onChange={(v) => upd((d) => { d.headSize = v })} />
              </Field>
            </div>
            <Check label="Double-headed" checked={o.double} onChange={(v) => upd((d) => { d.double = v })} />
          </>
        )}
        <Check label="Smooth curve" checked={o.smooth} onChange={(v) => upd((d) => { d.smooth = v })} />
        <Field label="Text along the arrow">
          <input value={o.text} placeholder="none" onChange={(e) => upd((d) => { d.text = e.target.value })} />
        </Field>
        <h4>Look</h4>
        <WobbleField o={o} onChange={(v) => upd((d) => { d.wobble = v })} hint="Makes the arrow wander like a pen line. 0 (the default) is exact." />
        <ToneField tone={o.tone} onChange={(t) => upd((d) => { d.tone = t })} hint="Fills the body of a tactical block arrow. Line arrows have no body, so it has no effect on them." />

        <p className="hint">
          {o.points.length} nodes · layer “{layer.name}”. Add nodes with a double-click on the line to curve it, drag them to reshape. The
          arrow points the way you drew it. Arrows are drawn cleanly, not by hand.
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
