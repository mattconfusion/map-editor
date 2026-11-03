import { useStore } from '../store'
import { findObject } from '../model/project'
import { LABEL_PRESETS } from '../model/annotation'
import type { LabelFont, LabelObject, LabelPreset, Layer } from '../model/types'
import { FONT_LABELS } from '../render/text'
import { Check, Field, NumField, ToneField, WobbleField } from './controls'

export function LabelPanel({ o, layer }: { o: LabelObject; layer: Layer }) {
  const edit = useStore.getState().edit
  const upd = (fn: (d: LabelObject) => void) =>
    edit((draft) => {
      const f = findObject(draft, o.id)
      if (f && f.object.type === 'Label') fn(f.object)
    })
  const onPath = o.points.length > 1

  return (
    <div className="panel-body">
      <section>
        <h3>{onPath ? 'Text on a path' : 'Label'}</h3>
        <Field label="Text">
          <textarea
            rows={onPath ? 2 : 3}
            value={o.text}
            onChange={(e) => upd((d) => { d.text = e.target.value; d.name = e.target.value.split('\n')[0].slice(0, 28) || d.name })}
          />
        </Field>
        <Field label="Style preset (resets the style below)">
          <select
            value={o.preset}
            onChange={(e) => upd((d) => {
              d.preset = e.target.value as LabelPreset
              const { text: _text, ...style } = LABEL_PRESETS[d.preset].make
              Object.assign(d, style)
            })}
          >
            {Object.entries(LABEL_PRESETS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </select>
        </Field>
        <div className="row">
          <Field label="Font">
            <select value={o.font} onChange={(e) => upd((d) => { d.font = e.target.value as LabelFont })}>
              {Object.entries(FONT_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </Field>
          <Field label="Size">
            <NumField value={o.size} min={1} step={0.5} onChange={(v) => upd((d) => { d.size = v })} />
          </Field>
        </div>
        <div className="row">
          <Check label="Bold" checked={o.bold} onChange={(v) => upd((d) => { d.bold = v })} />
          <Check label="Italic" checked={o.italic} onChange={(v) => upd((d) => { d.italic = v })} />
          <Check label="Capitals" checked={o.caps} onChange={(v) => upd((d) => { d.caps = v })} />
        </div>
        <div className="row">
          <Field label="Letter spacing (em)">
            <NumField value={o.spacing} min={0} max={1.5} step={0.02} onChange={(v) => upd((d) => { d.spacing = v })} />
          </Field>
          <Field label="Align">
            <select value={o.align} onChange={(e) => upd((d) => { d.align = e.target.value as LabelObject['align'] })}>
              <option value="start">Start</option>
              <option value="middle">Centre</option>
              <option value="end">End</option>
            </select>
          </Field>
        </div>
        <div className="row">
          <Field label="Colour">
            <select value={o.color} onChange={(e) => upd((d) => { d.color = e.target.value as LabelObject['color'] })}>
              <option value="black">Black</option>
              <option value="white">White</option>
            </select>
          </Field>
          <Check label="Halo (knock-out)" checked={o.halo} onChange={(v) => upd((d) => { d.halo = v })} />
        </div>
        {onPath ? (
          <>
            <Field label="Offset from the path (negative = above)">
              <NumField value={o.lift} step={0.5} onChange={(v) => upd((d) => { d.lift = v })} />
            </Field>
            <Check label="Smooth curve" checked={o.smooth} onChange={(v) => upd((d) => { d.smooth = v })} />
          </>
        ) : (
          <div className="row">
            <Field label="Rotation °">
              <NumField value={o.rotation} step={5} onChange={(v) => upd((d) => { d.rotation = v })} />
            </Field>
            <Field label="Bend (−1 … 1)">
              <NumField value={o.bend} min={-1} max={1} step={0.1} onChange={(v) => upd((d) => { d.bend = v })} />
            </Field>
          </div>
        )}
        <h4>Look</h4>
        <WobbleField o={o} onChange={(v) => upd((d) => { d.wobble = v })} hint="Gives each letter its own slight baseline shift and tilt, as if written one at a time. 0 is clean type." />
        <ToneField tone={o.tone} onChange={(t) => upd((d) => { d.tone = t })} hint="A box behind a straight label, or a band along the path for text on a path." />

        <p className="hint">
          Layer “{layer.name}”. {onPath ? 'Drag the nodes to reshape the path; the text flips to read left to right.' : 'Drag to move it. Bend only applies to a single line.'}
          {' '}Fonts come from your system, so an exported SVG shows the same typeface only on a machine that has it.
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
