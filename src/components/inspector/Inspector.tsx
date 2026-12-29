import {
  SlidersHorizontal,
  Clapperboard,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  Timer,
  Info,
  Move,
} from 'lucide-react'
import { Button } from '../ui/button'
import { change, muteAll, select, trimEdge, useEditor } from '../../stores/editor'
import { media } from '../../engine/media/library'
import { timecode, frameUs, setTrack, setVisual, trim, US, type Span } from '../../engine/timeline'
import { newVisual, type Project, type Visual } from '../../types/project'
function Field({ label, value }: { label: string; value: string }) {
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
function NumberField({ label, value, unit = '', min, max, disabled, commit }: NumberProps) {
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
export function Inspector() {
  const p = useEditor((s) => s.history.project),
    t = useEditor((s) => s.timeline),
    selection = useEditor((s) => s.selected)
  const span = t.spans.find((s) => s.clip.id === selection)
  const { fps, width, height } = p.canvas
  const silent = p.sequence.tracks.every((track) => track.muted)
  return (
    <section className="panel inspector">
      <header className="panel-head">
        <h2>
          <SlidersHorizontal />
          Inspector
        </h2>
        {span && (
          <Button size="sm" onClick={() => select(null)}>
            Sequence
          </Button>
        )}
      </header>
      <div className="scroll">
        {span ? (
          <ClipPanel
            key={span.clip.id}
            span={span}
            canvas={p.canvas}
            locked={t.lanes[span.trackIndex]!.track.locked}
          />
        ) : (
          <>
            <div className="group">
              <div className="identity">
                <span className="file-icon">
                  <Clapperboard />
                </span>
                <div className="min-w-0">
                  <strong className="truncate">{p.sequence.name}</strong>
                  <small>Timeline settings</small>
                </div>
              </div>
              <Field label="Resolution" value={width + ' × ' + height} />
              <div className="field">
                <label htmlFor="fps">Frame rate</label>
                <select
                  id="fps"
                  value={fps}
                  onChange={(e) =>
                    change((d) => {
                      d.canvas.fps = +e.target.value
                    })
                  }
                >
                  {[...new Set([fps, 24, 25, 30, 50, 60])]
                    .sort((a, b) => a - b)
                    .map((n) => (
                      <option key={n} value={n}>
                        {n} fps
                      </option>
                    ))}
                </select>
              </div>
              <Field label="Duration" value={timecode(t.total, fps)} />
              <Field label="Clips" value={String(t.spans.length)} />
            </div>
            <div className="group">
              <h3>Sequence audio</h3>
              <div className="field">
                Include sound
                <button
                  aria-label="Include sound"
                  role="switch"
                  aria-checked={!silent}
                  onClick={() => muteAll(!silent)}
                >
                  <span />
                </button>
              </div>
              {p.sequence.tracks.map((track) => (
                <NumberField
                  key={track.id}
                  label={track.name + ' gain'}
                  unit="%"
                  min={0}
                  max={200}
                  value={track.gain * 100}
                  commit={(n) => change((d) => setTrack(d, track.id, { gain: n / 100 }))}
                />
              ))}
              <Field label="Output" value="Stereo · 48 kHz" />
            </div>
            <p className="help">
              <Info />
              {t.total
                ? 'Select a clip on the timeline to adjust its source in and out points.'
                : 'First clip sets size and frame rate.'}
            </p>
          </>
        )}
      </div>
    </section>
  )
}
function ClipPanel({ span, canvas, locked }: { span: Span; canvas: Project['canvas']; locked: boolean }) {
  const { clip, asset } = span
  const { fps } = canvas
  return (
    <>
      <div className="group">
        <div className="identity">
          {media(asset)?.poster && <img src={media(asset)?.poster} alt="" />}
          <div className="min-w-0">
            <strong className="truncate" title={asset.name}>
              {asset.name}
            </strong>
            <small>
              {asset.width} × {asset.height} · {asset.fps} fps
            </small>
          </div>
        </div>
        {locked && <p className="hint">Unlock the track to edit this clip.</p>}
        <Field label="Timeline start" value={timecode(span.start, fps)} />
        <Field label="Duration" value={timecode(span.end - span.start, fps)} />
      </div>
      <div className="group">
        <div className="row justify-between">
          <h3>
            <Timer />
            Trim source
          </h3>
          <Button
            title="Reset source range"
            disabled={locked || (!clip.inUs && clip.outUs === asset.duration)}
            onClick={() => {
              change((p) => {
                trim(p, clip.id, 'outUs', asset.duration)
                trim(p, clip.id, 'inUs', 0)
              })
            }}
          >
            <RotateCcw />
          </Button>
        </div>
        {(['inUs', 'outUs'] as const).map((edge) => {
          const name = edge === 'inUs' ? 'In' : 'Out',
            time = clip[edge],
            step = frameUs(1, fps)
          return (
            <div className="field" key={edge}>
              <label htmlFor={edge}>{name} (s)</label>
              <div className="row trim-input">
                <Button
                  title={'Decrease ' + name + ' by a frame'}
                  disabled={locked || (edge === 'inUs' ? time === 0 : time - clip.inUs <= step)}
                  onClick={() => trimEdge(edge, time - step)}
                >
                  <ChevronLeft />
                </Button>
                <input
                  aria-label={'Source ' + name.toLowerCase() + ' seconds'}
                  id={edge}
                  disabled={locked}
                  type="number"
                  min={0}
                  step="any"
                  key={time}
                  defaultValue={+(time / US).toFixed(6)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') e.currentTarget.blur()
                  }}
                  onBlur={(e) => {
                    const value = e.target.valueAsNumber
                    if (Number.isFinite(value) && Math.round(value * US) !== time) trimEdge(edge, value * US)
                    e.target.value = String(time / US)
                  }}
                />
                <Button
                  title={'Increase ' + name + ' by a frame'}
                  disabled={locked || (edge === 'outUs' ? time >= asset.duration : clip.outUs - time <= step)}
                  onClick={() => trimEdge(edge, time + step)}
                >
                  <ChevronRight />
                </Button>
              </div>
            </div>
          )
        })}
      </div>
      <TransformPanel id={clip.id} visual={clip.visual} canvas={canvas} locked={locked} />
      <div className="group">
        <h3>Source details</h3>
        <Field label="Video" value={asset.codec.toUpperCase()} />
        <Field
          label="Audio"
          value={
            asset.audio
              ? asset.audio.codec.toUpperCase() + ' · ' + asset.audio.rate / 1000 + ' kHz'
              : 'Silent'
          }
        />
        <Field label="File size" value={(asset.size / 1e6).toFixed(2) + ' MB'} />
      </div>
    </>
  )
}
type TransformProps = { id: string; visual: Visual; canvas: Project['canvas']; locked: boolean }
function TransformPanel({ id, visual: v, canvas, locked }: TransformProps) {
  const set = (patch: Partial<Visual>) => change((p) => setVisual(p, id, patch))
  const percent = (
    label: string,
    value: number,
    patch: (n: number) => Partial<Visual>,
    min = 0,
    max = 100,
  ) => (
    <NumberField
      label={label}
      unit="%"
      min={min}
      max={max}
      disabled={locked}
      value={value * 100}
      commit={(n) => set(patch(n / 100))}
    />
  )
  return (
    <div className="group">
      <div className="row justify-between">
        <h3>
          <Move />
          Transform
        </h3>
        <Button
          title="Reset transform"
          disabled={locked || JSON.stringify(v) === JSON.stringify(newVisual())}
          onClick={() => set(newVisual())}
        >
          <RotateCcw />
        </Button>
      </div>
      <div className="field">
        <label htmlFor="fit">Framing</label>
        <select
          id="fit"
          disabled={locked}
          value={v.fit}
          onChange={(e) => set({ fit: e.target.value as Visual['fit'] })}
        >
          <option value="fit">Fit</option>
          <option value="fill">Fill</option>
        </select>
      </div>
      <NumberField
        label="Position X"
        unit="px"
        min={-10 * canvas.width}
        max={10 * canvas.width}
        disabled={locked}
        value={v.x * canvas.width}
        commit={(n) => set({ x: n / canvas.width })}
      />
      <NumberField
        label="Position Y"
        unit="px"
        min={-10 * canvas.height}
        max={10 * canvas.height}
        disabled={locked}
        value={v.y * canvas.height}
        commit={(n) => set({ y: n / canvas.height })}
      />
      {percent('Scale', v.scale, (scale) => ({ scale }), 1, 2000)}
      <NumberField
        label="Rotation"
        unit="°"
        min={-3600}
        max={3600}
        disabled={locked}
        value={v.rotation}
        commit={(rotation) => set({ rotation })}
      />
      {percent('Opacity', v.opacity, (opacity) => ({ opacity }))}
      {percent('Anchor X', v.anchorX, (anchorX) => ({ anchorX }))}
      {percent('Anchor Y', v.anchorY, (anchorY) => ({ anchorY }))}
      {(['left', 'top', 'right', 'bottom'] as const).map((side) => {
        const opposite = { left: 'right', right: 'left', top: 'bottom', bottom: 'top' } as const
        // Always leave at least one percent of the picture.
        const limit = Math.max(0, Math.floor((0.99 - v.crop[opposite[side]]) * 100))
        return (
          <div key={side}>
            {percent('Crop ' + side, v.crop[side], (n) => ({ crop: { ...v.crop, [side]: n } }), 0, limit)}
          </div>
        )
      })}
    </div>
  )
}
