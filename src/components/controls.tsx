import { useState } from 'react'
import type { MapObject } from '../model/types'
import { wobbleOf } from '../model/wobble'
import type { ReactNode } from 'react'

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
    </label>
  )
}

interface NumProps {
  value: number
  onChange: (v: number) => void
  min?: number
  max?: number
  step?: number
  disabled?: boolean
}

/** Number input that only commits on blur/Enter so partial typing never resizes the canvas. */
export function NumField({ value, onChange, min, max, step, disabled }: NumProps) {
  // `draft` is only set while the user is typing; otherwise the prop is the source of truth
  const [draft, setDraft] = useState<string | null>(null)
  const commit = () => {
    if (draft === null) return
    let v = parseFloat(draft)
    setDraft(null)
    if (!Number.isFinite(v)) return
    if (min !== undefined) v = Math.max(min, v)
    if (max !== undefined) v = Math.min(max, v)
    if (v !== value) onChange(v)
  }
  return (
    <input
      type="number"
      value={draft ?? String(value)}
      step={step}
      disabled={disabled}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
    />
  )
}

export function Check({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="check">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>{label}</span>
    </label>
  )
}

/**
 * Optional greyscale background for an area: a switch and a lightness from 0 (black) to 100 (white).
 * `tone` is 0–1, or undefined for no background.
 */
export function ToneField({ tone, onChange, hint }: { tone: number | undefined; onChange: (t: number | undefined) => void; hint?: string }) {
  const on = tone !== undefined
  const level = Math.round((tone ?? 0.85) * 255)
  return (
    <>
      <Check label="Grey background" checked={on} onChange={(v) => onChange(v ? 0.85 : undefined)} />
      {on && (
        <div className="row">
          <Field label="Lightness (0 black – 100 white)">
            <NumField value={Math.round(tone * 100)} min={0} max={100} step={5} onChange={(v) => onChange(v / 100)} />
          </Field>
          <span className="swatch" style={{ background: `rgb(${level},${level},${level})` }} />
        </div>
      )}
      {on && hint && <p className="hint">{hint}</p>}
    </>
  )
}

/** How hand-drawn an object is: 0 is perfectly clean, 1 the usual hand, up to 3 very loose. Each kind of object has its own default. */
export function WobbleField({ o, onChange, hint }: { o: MapObject; onChange: (v: number) => void; hint?: string }) {
  return (
    <>
      <Field label="Hand-drawn wobble (0 = clean, 3 = loose)">
        <NumField value={Math.round(wobbleOf(o) * 100) / 100} min={0} max={3} step={0.1} onChange={onChange} />
      </Field>
      {hint && <p className="hint">{hint}</p>}
    </>
  )
}
