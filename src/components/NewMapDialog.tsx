import { useMemo, useState } from 'react'
import { useStore } from '../store'
import { createProject, defaultNewMap, exceedsLimit } from '../model/project'
import type { NewMapOptions } from '../model/project'
import { SIZE_PRESETS, round } from '../model/units'
import type { Units } from '../model/types'
import { renderSvg } from '../render/svg'
import { Check, Field, NumField } from './controls'

export function NewMapDialog() {
  const [o, setO] = useState<NewMapOptions>(defaultNewMap)
  const [lock, setLock] = useState(false)
  const [orientation, setOrientation] = useState<'landscape' | 'portrait'>('landscape')

  const patch = (p: Partial<NewMapOptions>) => setO((cur) => ({ ...cur, ...p }))

  const project = useMemo(() => createProject(o), [o])
  const tooBig = exceedsLimit(project.canvas)
  const previewSvg = useMemo(
    () =>
      renderSvg(project, { mode: 'export', sectionLines: true, sectionLabels: true, frame: true }, undefined, 1, 'white').replace(
        /width="[\d.]+" height="[\d.]+"/,
        'width="100%" height="100%"',
      ),
    [project],
  )

  const setWidth = (width: number) => {
    if (o.shape === 'square') return patch({ width, height: width })
    if (lock) return patch({ width, height: round((width * o.height) / o.width) })
    patch({ width })
  }
  const setHeight = (height: number) => {
    if (lock) return patch({ height, width: round((height * o.width) / o.height) })
    patch({ height })
  }
  const setShape = (shape: NewMapOptions['shape']) =>
    patch(shape === 'square' ? { shape, height: o.width } : { shape })
  const setOrientation2 = (ori: 'landscape' | 'portrait') => {
    setOrientation(ori)
    const [a, b] = [Math.max(o.width, o.height), Math.min(o.width, o.height)]
    patch(ori === 'landscape' ? { width: a, height: b } : { width: b, height: a })
  }
  const applyPreset = (label: string) => {
    const pr = SIZE_PRESETS.find((p) => p.label === label)
    if (!pr) return
    const land = orientation === 'landscape'
    patch({
      shape: pr.width === pr.height ? 'square' : 'rectangle',
      width: land ? pr.width : pr.height,
      height: land ? pr.height : pr.width,
      units: pr.units,
      dpi: pr.dpi ?? o.dpi,
    })
  }

  const create = () => {
    const p = createProject(o)
    useStore.getState().loadProject(p)
    useStore.getState().set({ dialog: null, tab: 'canvas' })
  }

  return (
    <div className="modal-backdrop">
      <div className="modal wide">
        <h2>New map</h2>
        <div className="modal-body">
          <div className="form">
            <Field label="Name">
              <input value={o.name} onChange={(e) => patch({ name: e.target.value })} />
            </Field>
            <Field label="Shape">
              <select value={o.shape} onChange={(e) => setShape(e.target.value as NewMapOptions['shape'])}>
                <option value="rectangle">Rectangle</option>
                <option value="square">Square</option>
              </select>
            </Field>
            <Field label="Preset">
              <select value="" onChange={(e) => applyPreset(e.target.value)}>
                <option value="">Custom…</option>
                {SIZE_PRESETS.map((p) => (
                  <option key={p.label}>{p.label}</option>
                ))}
              </select>
            </Field>
            {o.shape === 'rectangle' && (
              <Field label="Orientation">
                <select value={orientation} onChange={(e) => setOrientation2(e.target.value as 'landscape' | 'portrait')}>
                  <option value="landscape">Landscape</option>
                  <option value="portrait">Portrait</option>
                </select>
              </Field>
            )}
            <div className="row">
              <Field label={o.shape === 'square' ? 'Side' : 'Width'}>
                <NumField value={o.width} min={1} onChange={setWidth} />
              </Field>
              {o.shape === 'rectangle' && (
                <Field label="Height">
                  <NumField value={o.height} min={1} onChange={setHeight} />
                </Field>
              )}
              <Field label="Units">
                <select value={o.units} onChange={(e) => patch({ units: e.target.value as Units })}>
                  <option>px</option>
                  <option>mm</option>
                  <option>cm</option>
                  <option>in</option>
                </select>
              </Field>
            </div>
            {o.shape === 'rectangle' && <Check label="Lock aspect ratio" checked={lock} onChange={setLock} />}
            <div className="row">
              <Field label="Resolution">
                <select value={o.dpi} onChange={(e) => patch({ dpi: Number(e.target.value) })}>
                  {[72, 150, 300, 600].map((d) => (
                    <option key={d} value={d}>{d} DPI</option>
                  ))}
                </select>
              </Field>
              <Field label="Background">
                <select value={o.background} onChange={(e) => patch({ background: e.target.value as 'white' | 'transparent' })}>
                  <option value="white">White</option>
                  <option value="transparent">Transparent</option>
                </select>
              </Field>
            </div>
            <Check label="Border frame" checked={o.frame} onChange={(frame) => patch({ frame })} />
            <Field label="Map scale 1 :">
              <input
                type="number"
                placeholder="none"
                value={o.scale ?? ''}
                onChange={(e) => patch({ scale: e.target.value ? Number(e.target.value) : null })}
              />
            </Field>
            <div className="row">
              <Field label="Columns">
                <NumField value={o.columns} min={1} max={20} step={1} onChange={(columns) => patch({ columns: Math.round(columns) })} />
              </Field>
              <Field label="Rows">
                <NumField value={o.rows} min={1} max={20} step={1} onChange={(rows) => patch({ rows: Math.round(rows) })} />
              </Field>
            </div>
            {tooBig && <p className="warn">That canvas exceeds 16000 px on its longest side at this resolution.</p>}
          </div>
          <div className="preview">
            <div
              className="preview-box"
              style={{ aspectRatio: `${project.canvas.width * 1} / ${project.canvas.height * 1}` }}
              dangerouslySetInnerHTML={{ __html: previewSvg }}
            />
          </div>
        </div>
        <div className="modal-actions">
          <button onClick={() => useStore.getState().set({ dialog: null })}>Cancel</button>
          <button className="primary" disabled={tooBig} onClick={create}>
            Create
          </button>
        </div>
      </div>
    </div>
  )
}
