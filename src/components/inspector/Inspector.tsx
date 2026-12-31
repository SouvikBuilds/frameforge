import { useRef, useState } from 'react'
import {
  SlidersHorizontal,
  Clapperboard,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  Timer,
  Info,
  Move,
  Blend,
  Diamond,
  Gauge,
  Layers,
  Trash2,
  Palette,
  ZoomIn,
  Sparkles,
  Music,
  Type,
  AlignLeft,
  AlignCenter,
  AlignRight,
} from 'lucide-react'
import { Button } from '../ui/button'
import { Graph } from './Graph'
import { Field, GradeField, NumberField, SliderField } from './fields'
import {
  FollowPanel,
  GraphicPanel,
  MaskPanel,
  PointRow,
  RetimeTools,
  SoundTools,
  StyleField,
  VideoTools,
} from './extras'
import { change, muteAll, notify, select, trimEdge, useEditor } from '../../stores/editor'
import { media } from '../../engine/media/library'
import {
  clipEnd,
  hasJoin,
  lookAt,
  resetLook,
  setColor,
  type Tones,
  keyAt,
  poseAt,
  removeKey,
  setBlend,
  setGain,
  setSpeed,
  setKey,
  moveKey,
  setTransition,
  relocate,
  setDissolve,
  setAllLooks,
  setFades,
  setLook,
  setMotion,
  setShape,
  shapeOf,
  shapes,
  setTitle,
  moveEdge,
  timecode,
  frameUs,
  parseSourceTime,
  setTrack,
  styleTrack,
  setVisual,
  trim,
  US,
  type MediaSpan,
  type AudioSpan,
  type TitleSpan,
} from '../../engine/timeline'
import { fontIds, fonts, type FontId } from '../../config/fonts'
import {
  blendNames,
  clipMoves,
  easeNames,
  filterTones,
  looks,
  nameOf,
  titleMoves,
  transitionNames,
} from '../../config/effects'
import { useClock } from '../../hooks/useClock'
import { player } from '../../engine/playback/player'
import {
  maxSpeed,
  minSpeed,
  newVisual,
  type BlendMode,
  type AudioClip,
  type Clip,
  type Key,
  type Motion,
  type Project,
  type SteadyMotion,
  type Title,
  type TitleClip,
  type Transition,
  type Visual,
} from '../../types/project'
export function Inspector() {
  const p = useEditor((s) => s.history.project),
    t = useEditor((s) => s.timeline),
    selection = useEditor((s) => s.selected)
  const span = t.spans.find((s) => s.clip.id === selection)
  const { fps, width, height } = p.canvas
  const silent = t.sources.every(({ track }) => track.muted)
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
        {span?.kind === 'media' ? (
          <ClipPanel
            key={span.clip.id}
            span={span}
            joined={hasJoin(
              t.videos.find((l) => l.track.id === span.trackId)!,
              span.index,
            )}
            canvas={p.canvas}
            locked={t.lanes[span.trackIndex]!.track.locked}
          />
        ) : span?.kind === 'audio' ? (
          <AudioPanel key={span.clip.id} span={span} locked={t.lanes[span.trackIndex]!.track.locked} />
        ) : span ? (
          <TitlePanel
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
                <label htmlFor="shape">Video shape</label>
                <select
                  id="shape"
                  value={shapeOf(p.canvas) ?? ''}
                  onChange={(e) => change((d) => setShape(d, e.target.value as keyof typeof shapes))}
                >
                  {!shapeOf(p.canvas) && (
                    <option value="" disabled>
                      Same as first clip
                    </option>
                  )}
                  {Object.keys(shapes).map((name) => (
                    <option key={name}>{name}</option>
                  ))}
                </select>
              </div>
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
              {t.sources.map(({ track }) => (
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
                ? 'Select a clip or title on the timeline to edit it.'
                : 'First clip sets size and frame rate.'}
            </p>
          </>
        )}
      </div>
    </section>
  )
}
function ClipPanel({
  span,
  joined,
  canvas,
  locked,
}: {
  span: MediaSpan
  joined: boolean
  canvas: Project['canvas']
  locked: boolean
}) {
  const { clip, asset } = span
  const { fps } = canvas
  const trimHint =
    asset.fps > 0
      ? `From source start, enter seconds (0.5s) or frames (13f at ${asset.fps} fps).`
      : 'Enter seconds (0.5s). This source has no known frame rate.'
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
            step = Math.round(frameUs(1, fps) * clip.speed)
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
                  aria-label={'Source ' + name.toLowerCase() + ' seconds or frames'}
                  aria-describedby="trim-units"
                  id={edge}
                  disabled={locked}
                  type="text"
                  spellCheck={false}
                  key={time}
                  defaultValue={+(time / US).toFixed(6)}
                  onKeyDown={(e) => {
                    if (e.nativeEvent.isComposing) return
                    if (e.key === 'Escape') e.currentTarget.value = String(time / US)
                    if (e.key === 'Enter' || e.key === 'Escape') e.currentTarget.blur()
                  }}
                  onBlur={(e) => {
                    const us = parseSourceTime(e.currentTarget.value, asset.fps)
                    e.currentTarget.value = String(time / US)
                    if (us === null) notify(trimHint)
                    else if (us !== time) trimEdge(edge, us)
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
        <p className="hint" id="trim-units">
          {trimHint}
        </p>
      </div>
      <PacePanel clip={clip} sound={!!asset.audio} locked={locked} />
      {joined && (
        <div className="group">
          <h3>
            <Blend />
            Transition in
          </h3>
          {span.lead > 0 && (
            <div className="field">
              <label htmlFor="transition">Transition</label>
              <select
                id="transition"
                disabled={locked}
                value={clip.dissolve?.kind}
                onChange={(e) => change((p) => setTransition(p, clip.id, e.target.value as Transition))}
              >
                {Object.entries(transitionNames).map(([kind, label]) => (
                  <option key={kind} value={kind}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
          )}
          <NumberField
            label="Transition length"
            unit="s"
            min={0}
            max={20}
            disabled={locked}
            value={(2 * span.lead) / US}
            commit={(n) => change((p) => setDissolve(p, clip.id, n * US))}
          />
          <p className="hint">
            Joins the clip in front to this one. Set 0 for a plain cut. Clips without unused footage at the
            cut are shortened to make room.
          </p>
        </div>
      )}
      <LookPanel clip={clip} locked={locked} />
      <MotionPanel clip={clip} moves={clipMoves} canvas={canvas} locked={locked} />
      <div className="group">
        <h3>
          <Layers />
          Blend
        </h3>
        <div className="field">
          <label htmlFor="blend">Blend mode</label>
          <select
            id="blend"
            disabled={locked}
            value={clip.blend}
            onChange={(e) => change((p) => setBlend(p, clip.id, e.target.value as BlendMode))}
          >
            {Object.entries(blendNames).map(([mode, label]) => (
              <option key={mode} value={mode}>
                {label}
              </option>
            ))}
          </select>
        </div>
        {clip.blend !== 'normal' && <p className="hint">Mixes this clip with the tracks below it.</p>}
      </div>
      <MaskPanel clip={clip} locked={locked} />
      <VideoTools asset={asset} locked={locked} />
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
type PaceProps = { clip: Clip | AudioClip; sound: boolean; locked: boolean }
function PacePanel({ clip, sound, locked }: PaceProps) {
  const visit = useRef(0)
  const set = (speed: number) => change((p) => setSpeed(p, clip.id, speed))
  return (
    <div className="group">
      <h3>
        <Gauge />
        {sound ? 'Speed and volume' : 'Speed'}
      </h3>
      <div className="row key-row">
        {[0.5, 1, 1.5, 2, 4].map((speed) => (
          <Button
            key={speed}
            size="sm"
            title={'Play at ' + speed + '× speed'}
            disabled={locked || clip.speed === speed}
            onClick={() => set(speed)}
          >
            {speed}×
          </Button>
        ))}
      </div>
      <NumberField
        label="Speed"
        unit="%"
        min={100 * minSpeed}
        max={100 * maxSpeed}
        disabled={locked}
        value={clip.speed * 100}
        commit={(n) => set(n / 100)}
      />
      <RetimeTools clip={clip} locked={locked} />
      {sound && (
        <SliderField
          label="Clip volume"
          min={0}
          max={200}
          disabled={locked}
          value={clip.gain * 100}
          begin={() => {
            visit.current = Date.now()
          }}
          change={(n) => change((p) => setGain(p, clip.id, n / 100), 'gain' + clip.id + visit.current)}
        />
      )}
      {sound && <SoundTools clip={clip} locked={locked} />}
    </div>
  )
}
function AudioPanel({ span, locked }: { span: AudioSpan; locked: boolean }) {
  const { clip, asset } = span
  return (
    <>
      <div className="group">
        <div className="identity">
          <span className="file-icon">
            <Music />
          </span>
          <div className="min-w-0">
            <strong className="truncate" title={asset.name}>
              {asset.name}
            </strong>
            <small>{asset.audio.codec.toUpperCase() + ' · ' + asset.audio.rate / 1000 + ' kHz'}</small>
          </div>
        </div>
        {locked && <p className="hint">Unlock the track to edit this clip.</p>}
        <NumberField
          label="Start"
          unit="s"
          min={0}
          max={86400}
          disabled={locked}
          value={span.start / US}
          commit={(n) => change((p) => relocate(p, clip.id, span.trackId, n * US))}
        />
        <NumberField
          label="Duration"
          unit="s"
          min={0}
          max={86400}
          disabled={locked}
          value={(span.end - span.start) / US}
          commit={(n) => change((p) => moveEdge(p, clip.id, 'end', span.start + n * US))}
        />
      </div>
      <PacePanel clip={clip} sound locked={locked} />
      <div className="group">
        <h3>
          <Sparkles />
          Fades
        </h3>
        {(['fadeInUs', 'fadeOutUs'] as const).map((side) => (
          <NumberField
            key={side}
            label={side === 'fadeInUs' ? 'Fade in' : 'Fade out'}
            unit="s"
            min={0}
            max={Math.min(600, (span.end - span.start) / US)}
            disabled={locked}
            value={clip[side] / US}
            commit={(n) => change((p) => setFades(p, clip.id, { [side]: Math.round(n * US) }))}
          />
        ))}
      </div>
      <div className="group">
        <h3>Source details</h3>
        <Field label="Used from" value={(clip.inUs / US).toFixed(2) + ' s'} />
        <Field label="File length" value={(asset.duration / US).toFixed(2) + ' s'} />
        <Field label="File size" value={(asset.size / 1e6).toFixed(2) + ' MB'} />
      </div>
    </>
  )
}
const alignments = [
  ['left', AlignLeft],
  ['center', AlignCenter],
  ['right', AlignRight],
] as const
const animations: Record<Title['enter']['type'], string> = {
  none: 'None',
  fade: 'Fade',
  slide: 'Slide up',
  zoom: 'Zoom',
  words: 'Word by word',
}
type TitleProps = { span: TitleSpan; canvas: Project['canvas']; locked: boolean }
const sliders = [
  ['brightness', 'Brightness', -100],
  ['contrast', 'Contrast', -100],
  ['exposure', 'Exposure (EV)', -3],
  ['shadows', 'Shadows', -100],
  ['midtones', 'Midtones', -100],
  ['highlights', 'Highlights', -100],
  ['saturation', 'Saturation', -100],
  ['warmth', 'Warmth', -100],
  ['tint', 'Tint', -100],
  ['fade', 'Fade', 0],
  ['vignette', 'Vignette', 0],
] as const
function LookPanel({ clip, locked }: { clip: Clip; locked: boolean }) {
  const visit = useRef(0)
  const { time } = useClock()
  const { id, colors } = clip
  const look = lookAt(clip, time),
    local = time - clip.startUs
  // With points, every change belongs to the playhead.
  const off = locked || (colors.length > 0 && (local < 0 || time >= clipEnd(clip)))
  const put = (patch: Partial<Tones>, merge?: string) =>
    change((p) => (colors.length ? setColor(p, id, local, patch) : setLook(p, id, patch)), merge)
  const { lut } = look
  // The style has its own field, so it does not decide the name of the filter.
  const filter = nameOf(looks, { ...look, lut: null, lutAmount: 1 })
  return (
    <div className="group">
      <div className="row justify-between">
        <h3>
          <Palette />
          Color
        </h3>
        <Button
          title="Reset color"
          disabled={locked || (filter === 'None' && !lut && !colors.length)}
          onClick={() => change((p) => resetLook(p, id, looks.None!))}
        >
          <RotateCcw />
        </Button>
      </div>
      <div className="field">
        <label htmlFor="filter">Filter</label>
        <select
          id="filter"
          disabled={off}
          value={filter ?? ''}
          onChange={(e) => put(filterTones(e.target.value))}
        >
          {!filter && (
            <option value="" disabled>
              Custom
            </option>
          )}
          {Object.keys(looks).map((name) => (
            <option key={name}>{name}</option>
          ))}
        </select>
      </div>
      <StyleField id={id} look={look} locked={locked} />
      <p className="hint">
        Type a value or use the arrow keys. Hold Shift while dragging for fine adjustments.
      </p>
      {sliders.map(([key, label, min]) => (
        <GradeField
          key={key}
          label={label}
          min={min}
          max={key === 'exposure' ? 3 : 100}
          step={key === 'exposure' ? 0.05 : 0.25}
          disabled={off}
          value={key === 'exposure' ? look[key] : look[key] * 100}
          begin={() => {
            visit.current = Date.now()
          }}
          change={(n) =>
            put(
              { [key]: key === 'exposure' ? n : n / 100 },
              key + id + (colors.length ? local : '') + visit.current,
            )
          }
        />
      ))}
      <PointRow
        name="color"
        clip={clip}
        points={colors}
        locked={locked}
        add={() => change((p) => setColor(p, id, local, {}))}
        remove={() => change((p) => setColor(p, id, local, null))}
      />
      {colors.length > 0 && (
        <p className="hint">Move the playhead and change a color. The colors change evenly between points.</p>
      )}
      <Button
        size="md"
        variant="outline"
        disabled={locked}
        onClick={() => change((p) => setAllLooks(p, look, id))}
      >
        Use on all video clips
      </Button>
    </div>
  )
}
type KeyProps = { clip: Clip | TitleClip; canvas: Project['canvas']; locked: boolean }
const channels = {
  scale: { name: 'Zoom', limits: [5, 2000], least: 50, unit: '%' },
  x: { name: 'Offset X', limits: [-1000, 1000], least: 50, unit: '%' },
  y: { name: 'Offset Y', limits: [-1000, 1000], least: 50, unit: '%' },
  rotation: { name: 'Rotation', limits: [-3600, 3600], least: 90, unit: '°' },
  opacity: { name: 'Opacity', limits: [0, 100], least: 100, unit: '%' },
} as const
type Channel = keyof typeof channels
/** The keyframes of one value as a curve. */
function KeyGraph({ clip, keys, locked }: { clip: Clip | TitleClip; keys: readonly Key[]; locked: boolean }) {
  const [channel, choose] = useState<Channel>('scale')
  const factor = channel === 'rotation' ? 1 : 100
  return (
    <>
      <div className="field">
        <label htmlFor="graph">Graph</label>
        <select id="graph" value={channel} onChange={(e) => choose(e.target.value as Channel)}>
          {Object.entries(channels).map(([key, { name }]) => (
            <option key={key} value={key}>
              {name}
            </option>
          ))}
        </select>
      </div>
      <Graph
        {...channels[channel]}
        clip={clip}
        points={keys.map((k) => ({ at: k.at, value: k[channel] * factor }))}
        valueAt={(t) => poseAt(clip, t)[channel] * factor}
        locked={locked}
        move={(index, at, value, merge) =>
          change((p) => moveKey(p, clip.id, index, at, { [channel]: value / factor }), merge)
        }
        add={(at, value) => change((p) => setKey(p, clip.id, at, { [channel]: value / factor }))}
      />
    </>
  )
}
/** Edits the values at the playhead. Changing one between two keyframes adds a keyframe there. */
function KeyPanel({ clip, canvas, locked }: KeyProps) {
  const { time } = useClock()
  const project = useEditor((s) => s.history.project)
  const keys = clip.motion && 'keys' in clip.motion ? clip.motion.keys : []
  const end = clipEnd(clip),
    local = time - clip.startUs
  const inside = time >= clip.startUs && time < end
  const pose = poseAt(clip, time),
    current = keyAt(project, clip, local)
  const off = locked || !inside
  const put = (patch: Partial<Omit<Key, 'at'>>) => change((p) => setKey(p, clip.id, local, patch))
  const seen = keys.filter((k) => k.at >= 0 && clip.startUs + k.at < end)
  const half = frameUs(1, canvas.fps) / 2
  const previous = seen.findLast((k) => k.at < local - half),
    next = seen.find((k) => k.at > local + half)
  const go = (key?: Key) => key && player.seek(clip.startUs + key.at)
  const field = (
    label: string,
    unit: string,
    value: number,
    limit: [number, number],
    to: (n: number) => Partial<Key>,
  ) => (
    <NumberField
      key={label + local}
      label={label}
      unit={unit}
      min={limit[0]}
      max={limit[1]}
      disabled={off}
      value={value}
      commit={(n) => put(to(n))}
    />
  )
  return (
    <>
      <div className="row key-row">
        <Button title="Previous keyframe" disabled={!previous} onClick={() => go(previous)}>
          <ChevronLeft />
        </Button>
        <Button size="sm" disabled={off || !!current} onClick={() => put({})}>
          <Diamond />
          Add keyframe
        </Button>
        <Button
          title="Delete keyframe"
          disabled={off || !current}
          onClick={() => change((p) => removeKey(p, clip.id, local))}
        >
          <Trash2 />
        </Button>
        <Button title="Next keyframe" disabled={!next} onClick={() => go(next)}>
          <ChevronRight />
        </Button>
      </div>
      {field('Key zoom', '%', pose.scale * 100, [5, 2000], (n) => ({ scale: n / 100 }))}
      {field('Key offset X', 'px', pose.x * canvas.width, [-10 * canvas.width, 10 * canvas.width], (n) => ({
        x: n / canvas.width,
      }))}
      {field(
        'Key offset Y',
        'px',
        pose.y * canvas.height,
        [-10 * canvas.height, 10 * canvas.height],
        (n) => ({
          y: n / canvas.height,
        }),
      )}
      {field('Key rotation', '°', pose.rotation, [-3600, 3600], (n) => ({ rotation: n }))}
      {field('Key opacity', '%', pose.opacity * 100, [0, 100], (n) => ({ opacity: n / 100 }))}
      <div className="field">
        <label htmlFor="ease">Speed to next</label>
        <select
          id="ease"
          disabled={off || !current}
          value={current?.ease ?? ''}
          onChange={(e) => put({ ease: e.target.value as Key['ease'] })}
        >
          {!current && <option value="">Go to a keyframe</option>}
          {Object.entries(easeNames).map(([ease, label]) => (
            <option key={ease} value={ease}>
              {label}
            </option>
          ))}
        </select>
      </div>
      <KeyGraph clip={clip} keys={keys} locked={locked} />
      <p className="hint">
        {inside
          ? 'Move the playhead and change a value. A keyframe is added there.'
          : 'Move the playhead onto this clip to edit its keyframes.'}
      </p>
    </>
  )
}
type MotionProps = {
  clip: Clip | TitleClip
  moves: Record<string, SteadyMotion>
  canvas: Project['canvas']
  locked: boolean
}
function MotionPanel({ clip, moves, canvas, locked }: MotionProps) {
  const { id, motion } = clip
  const steady = motion && 'from' in motion ? motion : null
  const set = (value: Motion) => change((p) => setMotion(p, id, value))
  const name = steady && nameOf(moves, steady)
  const choose = (value: string) => {
    if (value !== 'keys') {
      set(moves[value] ?? null)
      return
    }
    const last = clipEnd(clip) - clip.startUs - frameUs(1, canvas.fps)
    const local = Math.max(0, Math.min(last, player.snapshot().time - clip.startUs))
    change((p) => setKey(p, id, local))
  }
  return (
    <div className="group">
      <h3>
        <ZoomIn />
        Movement
      </h3>
      <div className="field">
        <label htmlFor="movement">Movement</label>
        <select
          id="movement"
          disabled={locked}
          value={steady ? (name ?? 'custom') : motion ? 'keys' : ''}
          onChange={(e) => choose(e.target.value)}
        >
          <option value="">None</option>
          {Object.keys(moves).map((move) => (
            <option key={move}>{move}</option>
          ))}
          <option value="keys">Keyframes</option>
          {steady && !name && (
            <option value="custom" disabled>
              Custom
            </option>
          )}
        </select>
      </div>
      {motion && !steady && <KeyPanel clip={clip} canvas={canvas} locked={locked} />}
      {steady &&
        (['from', 'to'] as const).map((side) => {
          const label = side === 'from' ? 'Start' : 'End',
            pose = steady[side]
          const put = (patch: Partial<typeof pose>) => set({ ...steady, [side]: { ...pose, ...patch } })
          return (
            <div key={side}>
              <NumberField
                label={label + ' zoom'}
                unit="%"
                min={5}
                max={2000}
                disabled={locked}
                value={pose.scale * 100}
                commit={(n) => put({ scale: n / 100 })}
              />
              {(['x', 'y'] as const).map((axis) => {
                const size = axis === 'x' ? canvas.width : canvas.height
                return (
                  <NumberField
                    key={axis}
                    label={label + ' offset ' + axis.toUpperCase()}
                    unit="px"
                    min={-10 * size}
                    max={10 * size}
                    disabled={locked}
                    value={pose[axis] * size}
                    commit={(n) => put({ [axis]: n / size })}
                  />
                )
              })}
            </div>
          )
        })}
    </div>
  )
}
function TitlePanel({ span, canvas, locked }: TitleProps) {
  const { id, title } = span.clip
  // Typing in one visit to the field, or one pass over the color picker, is one undo step.
  const visit = useRef(0)
  const set = (patch: Partial<Title>, merge?: string) =>
    change((p) => setTitle(p, id, patch), merge && merge + id + visit.current)
  const begin = () => {
    visit.current = Date.now()
  }
  return (
    <>
      <div className="group">
        <h3>
          <Type />
          {title.graphic ? 'Shape or picture' : 'Title'}
        </h3>
        {locked && <p className="hint">Unlock the track to edit this title.</p>}
        {!title.graphic && (
          <textarea
            className="title-text"
            aria-label="Title text"
            rows={3}
            maxLength={2000}
            disabled={locked}
            value={title.text}
            onFocus={begin}
            onChange={(e) => set({ text: e.target.value }, 'text')}
          />
        )}
        <NumberField
          label="Start"
          unit="s"
          min={0}
          max={86400}
          disabled={locked}
          value={span.start / US}
          commit={(n) => change((p) => relocate(p, id, span.trackId, n * US))}
        />
        <NumberField
          label="Duration"
          unit="s"
          min={0}
          max={86400}
          disabled={locked}
          value={(span.end - span.start) / US}
          commit={(n) => change((p) => moveEdge(p, id, 'end', span.start + n * US))}
        />
      </div>
      <div className="group">
        <h3>
          <Move />
          Style
        </h3>
        {title.graphic && <GraphicPanel graphic={title.graphic} canvas={canvas} locked={locked} set={set} />}
        {!title.graphic && (
          <>
            <div className="field">
              <label htmlFor="font">Font</label>
              <select
                id="font"
                disabled={locked}
                value={title.font}
                onChange={(e) => set({ font: e.target.value as FontId })}
              >
                {[true, false].map((bundled) => (
                  <optgroup
                    key={String(bundled)}
                    label={bundled ? 'Same on every computer' : 'From this computer'}
                  >
                    {fontIds
                      .filter((font) => fonts[font].bundled === bundled)
                      .map((font) => (
                        <option key={font} value={font}>
                          {fonts[font].name}
                        </option>
                      ))}
                  </optgroup>
                ))}
              </select>
            </div>
            <NumberField
              label="Size"
              unit="px"
              min={canvas.height * 0.01}
              max={canvas.height}
              disabled={locked}
              value={title.size * canvas.height}
              commit={(n) => set({ size: n / canvas.height })}
            />
          </>
        )}
        {title.graphic?.kind !== 'image' && (
          <div className="field">
            <label htmlFor="color">Color</label>
            <input
              id="color"
              type="color"
              disabled={locked}
              value={title.color}
              onFocus={begin}
              onChange={(e) => set({ color: e.target.value.toLowerCase() }, 'color')}
            />
          </div>
        )}
        {!title.graphic && (
          <div className="field">
            Alignment
            <div className="row">
              {alignments.map(([align, Icon]) => (
                <Button
                  key={align}
                  title={'Align ' + align}
                  aria-pressed={title.align === align}
                  disabled={locked}
                  onClick={() => set({ align })}
                >
                  <Icon />
                </Button>
              ))}
            </div>
          </div>
        )}
        {(['x', 'y'] as const).map((axis) => {
          const size = axis === 'x' ? canvas.width : canvas.height
          return (
            <NumberField
              key={axis}
              label={'Position ' + axis.toUpperCase()}
              unit="px"
              min={-2 * size}
              max={2 * size}
              disabled={locked}
              value={title[axis] * size}
              commit={(n) => set({ [axis]: n / size })}
            />
          )
        })}
      </div>
      <div className="group">
        <h3>
          <Type />
          {title.graphic ? 'Edges' : 'Readability'}
        </h3>
        {(
          [
            ['shadow', 'Shadow', 100],
            ['outline', 'Outline', 30],
            ['box', 'Background box', 100],
          ] as const
        )
          .filter(
            ([key]) =>
              !title.graphic || key === 'shadow' || (key === 'outline' && title.graphic.kind !== 'image'),
          )
          .map(([key, label, max]) => (
            <SliderField
              key={key}
              label={label}
              min={0}
              max={max}
              disabled={locked}
              value={title[key] * 100}
              begin={begin}
              change={(n) => set({ [key]: n / 100 }, key)}
            />
          ))}
        {(
          [
            ['outlineColor', 'Outline color', title.outline],
            ['boxColor', 'Box color', title.box],
          ] as const
        ).map(
          ([key, label, used]) =>
            used > 0 &&
            !(title.graphic && key === 'boxColor') && (
              <div className="field" key={key}>
                <label htmlFor={key}>{label}</label>
                <input
                  id={key}
                  type="color"
                  disabled={locked}
                  value={title[key]}
                  onFocus={begin}
                  onChange={(e) => set({ [key]: e.target.value.toLowerCase() }, key)}
                />
              </div>
            ),
        )}
      </div>
      {!title.graphic && (
        <div className="group">
          <Button
            size="md"
            variant="outline"
            disabled={locked}
            onClick={() => change((p) => styleTrack(p, id))}
          >
            Use this style on the whole track
          </Button>
        </div>
      )}
      <FollowPanel locked={locked} />
      <MotionPanel clip={span.clip} moves={titleMoves} canvas={canvas} locked={locked} />
      <div className="group">
        <h3>
          <Sparkles />
          Animation
        </h3>
        {(['enter', 'exit'] as const).map((side) => {
          const name = side === 'enter' ? 'Entrance' : 'Exit',
            value = title[side]
          return (
            <div key={side}>
              <div className="field">
                <label htmlFor={side}>{name}</label>
                <select
                  id={side}
                  disabled={locked}
                  value={value.type}
                  onChange={(e) =>
                    set({ [side]: { ...value, type: e.target.value as Title['enter']['type'] } })
                  }
                >
                  {Object.entries(animations).map(([type, label]) => (
                    <option key={type} value={type}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
              {value.type !== 'none' && (
                <NumberField
                  label={name + ' length'}
                  unit="s"
                  min={0}
                  max={10}
                  disabled={locked}
                  value={value.us / US}
                  commit={(n) => set({ [side]: { ...value, us: Math.round(n * US) } })}
                />
              )}
            </div>
          )
        })}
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
