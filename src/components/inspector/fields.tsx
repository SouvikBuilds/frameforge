import { useRef } from 'react'

export function Field({ label, value }: { label: string; value: string }) {
  return (
    <div className="field">
      <span>{label}</span>
      <b>{value}</b>
    </div>
  )
}
type NumberProps = {
  label: string
  value: number
  unit?: string
  min?: number
  max?: number
  disabled?: boolean
  commit: (value: number) => void
}
/** Commits on Enter or blur, so typing a value creates one undo step. */
export function NumberField({ label, value, unit = '', min, max, disabled, commit }: NumberProps) {
  const shown = +value.toFixed(3)
  return (
    <div className="field">
      <span>
        {label}
        {unit && ' (' + unit + ')'}
      </span>
      <input
        className="number"
        aria-label={label}
        type="number"
        step="any"
        key={shown}
        min={min}
        max={max}
        disabled={disabled}
        defaultValue={shown}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur()
        }}
        onBlur={(e) => {
          const next = Math.min(max ?? Infinity, Math.max(min ?? -Infinity, e.target.valueAsNumber))
          if (Number.isFinite(next) && next !== shown) commit(next)
          else e.target.value = String(shown)
        }}
      />
    </div>
  )
}
type SliderProps = {
  label: string
  value: number
  min: number
  max: number
  disabled: boolean
  /** Starts a new undo step. */
  begin: () => void
  change: (value: number) => void
}
export function SliderField({ label, value, min, max, disabled, begin, change }: SliderProps) {
  const shown = Math.round(value)
  return (
    <label className="field slider">
      <span>{label}</span>
      <input
        type="range"
        aria-label={label}
        min={min}
        max={max}
        disabled={disabled}
        value={shown}
        onPointerDown={begin}
        onFocus={begin}
        onChange={(e) => change(+e.target.value)}
      />
      <b>{shown}</b>
    </label>
  )
}

/** Keep native range keys and add relative, fine dragging for narrow inspectors. */
export function GradeField({
  label,
  value,
  min,
  max,
  step,
  disabled,
  begin,
  change,
}: SliderProps & { step: number }) {
  const drag = useRef<{ x: number; start: number } | null>(null)
  const shown = +value.toFixed(2)
  const set = (v: number) => change(Math.max(min, Math.min(max, +(Math.round(v / step) * step).toFixed(2))))
  return (
    <div className="field grade-control">
      <span>{label}</span>
      <input
        type="range"
        aria-label={label}
        min={min}
        max={max}
        step={step}
        disabled={disabled}
        value={shown}
        onFocus={begin}
        onPointerDown={(e) => {
          begin()
          if (!e.shiftKey) return
          e.preventDefault()
          e.currentTarget.focus()
          e.currentTarget.setPointerCapture(e.pointerId)
          drag.current = { x: e.clientX, start: shown }
        }}
        onPointerMove={(e) => {
          const anchor = drag.current
          if (anchor) set(anchor.start + ((e.clientX - anchor.x) * step) / 4)
        }}
        onLostPointerCapture={() => {
          drag.current = null
        }}
        onChange={(e) => {
          if (!drag.current) set(e.target.valueAsNumber)
        }}
      />
      <input
        key={shown}
        className="number"
        aria-label={label + ' value'}
        type="number"
        defaultValue={shown}
        min={min}
        max={max}
        step={step}
        disabled={disabled}
        onFocus={(e) => {
          begin()
          e.currentTarget.select()
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') e.currentTarget.value = String(shown)
          if (e.key === 'Enter' || e.key === 'Escape') e.currentTarget.blur()
        }}
        onBlur={(e) => {
          const n = e.currentTarget.valueAsNumber
          e.currentTarget.value = String(shown)
          if (Number.isFinite(n) && n !== shown) set(n)
        }}
      />
    </div>
  )
}
