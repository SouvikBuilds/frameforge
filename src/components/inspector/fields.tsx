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
