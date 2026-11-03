import { useState } from 'react'
import { useStore } from '../store'
import { planJobs, outputSize, runExport, tooLarge } from '../export/export'
import type { ExportOptions } from '../export/export'
import { sectionName } from '../model/project'
import { Check, Field, NumField } from './controls'

export function ExportDialog() {
  const project = useStore((s) => s.project)
  const s = project.sections
  const px = project.canvas.units === 'px'
  const [dpi, setDpi] = useState(300)
  const [multiplier, setMultiplier] = useState(1)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [o, setO] = useState<ExportOptions>({
    format: 'png',
    pixelRatio: 1,
    scope: 'full',
    section: { col: 0, row: 0 },
    overlap: 0,
    background: project.canvas.background,
    oneBit: false,
    frame: project.canvas.frame.enabled,
    sectionLines: s.display === 'print',
    sectionLabels: s.labeling.enabled,
    grid: true,
  })
  const patch = (p: Partial<ExportOptions>) => setO((cur) => ({ ...cur, ...p }))

  const pixelRatio = px ? multiplier : dpi / project.canvas.dpi
  const full = { ...o, pixelRatio }
  const jobs = planJobs(project, full)
  const big = o.format === 'png' && jobs.some((j) => tooLarge(j.region, pixelRatio))
  const first = outputSize(jobs[0].region, pixelRatio)

  const go = async () => {
    setBusy(true)
    setError('')
    try {
      await runExport(project, full)
      useStore.getState().set({ dialog: null })
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="modal-backdrop">
      <div className="modal">
        <h2>Export</h2>
        <div className="form">
          <Field label="Format">
            <select value={o.format} onChange={(e) => patch({ format: e.target.value as 'svg' | 'png' })}>
              <option value="png">PNG</option>
              <option value="svg">SVG</option>
            </select>
          </Field>
          {o.format === 'png' &&
            (px ? (
              <Field label="Scale ×">
                <NumField value={multiplier} min={0.1} step={0.5} onChange={setMultiplier} />
              </Field>
            ) : (
              <Field label="Resolution">
                <select value={dpi} onChange={(e) => setDpi(Number(e.target.value))}>
                  {[72, 150, 300, 600].map((d) => (
                    <option key={d} value={d}>{d} DPI</option>
                  ))}
                </select>
              </Field>
            ))}
          <Field label="Scope">
            <select value={o.scope} onChange={(e) => patch({ scope: e.target.value as ExportOptions['scope'] })}>
              <option value="full">Whole map</option>
              <option value="section" disabled={s.columns * s.rows < 2}>Single section</option>
              <option value="all" disabled={s.columns * s.rows < 2}>All sections (separate files)</option>
            </select>
          </Field>
          {o.scope === 'section' && (
            <Field label="Section">
              <select
                value={`${o.section.col},${o.section.row}`}
                onChange={(e) => {
                  const [col, row] = e.target.value.split(',').map(Number)
                  patch({ section: { col, row } })
                }}
              >
                {Array.from({ length: s.rows }, (_, row) =>
                  Array.from({ length: s.columns }, (_, col) => (
                    <option key={`${col},${row}`} value={`${col},${row}`}>
                      {sectionName(project, col, row)}
                    </option>
                  )),
                )}
              </select>
            </Field>
          )}
          {o.scope !== 'full' && (
            <Field label="Tile overlap (px)">
              <NumField value={o.overlap} min={0} onChange={(overlap) => patch({ overlap })} />
            </Field>
          )}
          <Field label="Background">
            <select value={o.background} onChange={(e) => patch({ background: e.target.value as 'white' | 'transparent' })}>
              <option value="white">White</option>
              <option value="transparent">Transparent</option>
            </select>
          </Field>
          <Check label="Border frame" checked={o.frame} onChange={(frame) => patch({ frame })} />
          <Check
            label="Section lines"
            checked={o.sectionLines && s.display === 'print'}
            onChange={(sectionLines) => patch({ sectionLines })}
          />
          <Check label="Section labels" checked={o.sectionLabels} onChange={(sectionLabels) => patch({ sectionLabels })} />
          {project.grid?.enabled && <Check label="Reference grid" checked={o.grid} onChange={(grid) => patch({ grid })} />}
          {o.format === 'png' && (
            <Check label="True 1-bit (no antialiasing)" checked={o.oneBit} onChange={(oneBit) => patch({ oneBit })} />
          )}
          {s.display !== 'print' && <p className="hint">Section lines are set to “{s.display}” in Canvas settings, so they are not exported.</p>}
          <p className="hint">
            {jobs.length} file{jobs.length > 1 ? 's' : ''}
            {o.format === 'png' && ` · ${first.w} × ${first.h} px`}
          </p>
          {big && <p className="warn">Output exceeds 16000 px. Lower the resolution.</p>}
          {error && <p className="warn">{error}</p>}
        </div>
        <div className="modal-actions">
          <button onClick={() => useStore.getState().set({ dialog: null })}>Cancel</button>
          <button className="primary" disabled={busy || big} onClick={go}>
            {busy ? 'Exporting…' : 'Export'}
          </button>
        </div>
      </div>
    </div>
  )
}
