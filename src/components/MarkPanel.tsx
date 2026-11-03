import { useStore } from '../store'
import { findObject } from '../model/project'
import { niceBar } from '../model/annotation'
import { REAL_UNIT_M, metersPerPx } from '../model/units'
import type { CompassObject, Layer, RealUnit, ScaleBarObject } from '../model/types'
import { Field, NumField, ToneField, WobbleField } from './controls'

const del = (id: string) => {
  useStore.getState().edit((d) => { for (const l of d.layers) l.objects = l.objects.filter((x) => x.id !== id) })
  useStore.getState().set({ selection: null })
}

export function CompassPanel({ o, layer }: { o: CompassObject; layer: Layer }) {
  const upd = (fn: (d: CompassObject) => void) =>
    useStore.getState().edit((draft) => {
      const f = findObject(draft, o.id)
      if (f && f.object.type === 'Compass') fn(f.object)
    })
  return (
    <div className="panel-body">
      <section>
        <h3>Compass</h3>
        <Field label="Style">
          <select value={o.style} onChange={(e) => upd((d) => { d.style = e.target.value as CompassObject['style'] })}>
            <option value="arrow">North arrow</option>
            <option value="rose">Compass rose</option>
          </select>
        </Field>
        <div className="row">
          <Field label="Size">
            <NumField value={o.size} min={6} step={2} onChange={(v) => upd((d) => { d.size = v })} />
          </Field>
          <Field label="North points °">
            <NumField value={o.rotation} step={5} onChange={(v) => upd((d) => { d.rotation = v })} />
          </Field>
        </div>
        <h4>Look</h4>
        <WobbleField o={o} onChange={(v) => upd((d) => { d.wobble = v })} hint="How far the brush lines stray from true." />
        <ToneField tone={o.tone} onChange={(t) => upd((d) => { d.tone = t })} hint="A disc of tone behind the compass." />
        <p className="hint">Layer “{layer.name}”. 0° is straight up; turn it if your map is not drawn with north at the top. Drag to move it.</p>
        <button className="danger" onClick={() => del(o.id)}>Delete</button>
      </section>
    </div>
  )
}

export function ScaleBarPanel({ o, layer }: { o: ScaleBarObject; layer: Layer }) {
  const project = useStore((s) => s.project)
  const mpp = metersPerPx(project.canvas)
  const upd = (fn: (d: ScaleBarObject) => void) =>
    useStore.getState().edit((draft) => {
      const f = findObject(draft, o.id)
      if (f && f.object.type === 'ScaleBar') fn(f.object)
    })
  const total = o.segments * o.segmentValue
  return (
    <div className="panel-body">
      <section>
        <h3>Scale bar</h3>
        {!mpp && (
          <p className="warn">
            This map has no scale, so the bar cannot be drawn. Set one under “Map scale 1 :” in the Canvas tab.
          </p>
        )}
        <div className="row">
          <Field label="Segments">
            <NumField value={o.segments} min={1} max={10} step={1} onChange={(v) => upd((d) => { d.segments = Math.round(v) })} />
          </Field>
          <Field label="Segment length">
            <NumField value={o.segmentValue} min={0.01} step={50} onChange={(v) => upd((d) => { d.segmentValue = v })} />
          </Field>
          <Field label="Unit">
            <select value={o.unit} onChange={(e) => upd((d) => { d.unit = e.target.value as RealUnit })}>
              <option value="m">m</option>
              <option value="km">km</option>
              <option value="mi">mi</option>
              <option value="ft">ft</option>
            </select>
          </Field>
        </div>
        <div className="row">
          <Field label="Bar height">
            <NumField value={o.height} min={0.5} step={0.5} onChange={(v) => upd((d) => { d.height = v })} />
          </Field>
          <Field label="Text size">
            <NumField value={o.fontSize} min={1} step={0.5} onChange={(v) => upd((d) => { d.fontSize = v })} />
          </Field>
        </div>
        <button onClick={() => upd((d) => Object.assign(d, niceBar(project)))}>Fit to about a fifth of the map</button>
        <h4>Look</h4>
        <WobbleField o={o} onChange={(v) => upd((d) => { d.wobble = v })} hint="How far the brush lines stray from true." />
        <ToneField tone={o.tone} onChange={(t) => upd((d) => { d.tone = t })} hint="A panel of tone behind the bar and its numbers." />
        <p className="hint">
          Total {total} {o.unit}
          {mpp ? ` · ${Math.round((total * REAL_UNIT_M[o.unit]) / mpp)} px on the canvas` : ''} · layer “{layer.name}”. Drag to move it.
        </p>
        <button className="danger" onClick={() => del(o.id)}>Delete</button>
      </section>
    </div>
  )
}
