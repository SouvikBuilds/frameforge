import { useRef } from 'react'
import { ChevronLeft, ChevronRight, Circle, Crosshair, Diamond, Trash2, Wand2 } from 'lucide-react'
import { change, copyClip, evenOut, followObject, removeLight, useEditor } from '../../stores/editor'
import { media } from '../../engine/media/library'
import { gradientId } from '../../config/palettes'
import { styles } from '../../engine/renderer/resources'
import { useClock } from '../../hooks/useClock'
import { player } from '../../engine/playback/player'
import { curves, type Curve } from '../../engine/tools/retime'
import {
  clipEnd,
  frameUs,
  pointAt,
  pointGain,
  setClear,
  moveLevel,
  setLevel,
  setLevels,
  setLook,
  setMask,
} from '../../engine/timeline'
import {
  maskShapes,
  type AudioClip,
  type Clip,
  type Graphic,
  type Look,
  type Mask,
  type Project,
  type Title,
  type VideoAsset,
} from '../../types/project'
import { Button } from '../ui/button'
import { Graph } from './Graph'
import { VelocityEditor } from './Velocity'
import { NumberField, SliderField } from './fields'

const shapeNames: Record<Mask['shape'], string> = {
  rectangle: 'Rectangle',
  ellipse: 'Circle or oval',
  heart: 'Heart',
  star: 'Star',
  diamond: 'Diamond',
}
const newMask = (shape: Mask['shape']): Mask => ({
  shape,
  x: 0.5,
  y: 0.5,
  width: 0.6,
  height: 0.8,
  feather: 0,
  invert: false,
})
export function MaskPanel({ clip, locked }: { clip: Clip; locked: boolean }) {
  const visit = useRef(0)
  const { id, mask } = clip
  const put = (patch: Partial<Mask>, merge?: string) =>
    change((p) => setMask(p, id, { ...mask!, ...patch }), merge && merge + id + visit.current)
  const begin = () => {
    visit.current = Date.now()
  }
  return (
    <div className="group">
      <h3>
        <Circle />
        Mask
      </h3>
      <div className="field">
        <label htmlFor="mask">Mask shape</label>
        <select
          id="mask"
          disabled={locked}
          value={mask?.shape ?? ''}
          onChange={(e) => {
            const shape = e.target.value as Mask['shape'] | ''
            change((p) => setMask(p, id, shape ? { ...(mask ?? newMask(shape)), shape } : null))
          }}
        >
          <option value="">None</option>
          {maskShapes.map((shape) => (
            <option key={shape} value={shape}>
              {shapeNames[shape]}
            </option>
          ))}
        </select>
      </div>
      {mask && (
        <>
          {(
            [
              ['x', 'Mask X', 0, 100],
              ['y', 'Mask Y', 0, 100],
              ['width', 'Mask width', 1, 200],
              ['height', 'Mask height', 1, 200],
              ['feather', 'Soft edge', 0, 100],
            ] as const
          ).map(([key, label, min, max]) => (
            <SliderField
              key={key}
              label={label}
              min={min}
              max={max}
              disabled={locked}
              value={mask[key] * 100}
              begin={begin}
              change={(n) => put({ [key]: n / 100 }, key)}
            />
          ))}
          <label className="field check-field">
            Hide the inside instead
            <input
              type="checkbox"
              disabled={locked}
              checked={mask.invert}
              onChange={(e) => put({ invert: e.target.checked })}
            />
          </label>
        </>
      )}
    </div>
  )
}
export function StyleField({ id, look, locked }: { id: string; look: Look; locked: boolean }) {
  const visit = useRef(0)
  const custom = useEditor((s) => s.history.project.palettes)
  const tables = useEditor((s) => s.history.project.assets).filter((a) => a.kind === 'lut')
  return (
    <>
      <div className="field">
        <label htmlFor="style">Color style</label>
        <select
          id="style"
          disabled={locked}
          value={look.lut ?? ''}
          onChange={(e) => change((p) => setLook(p, id, { lut: e.target.value || null }))}
        >
          <option value="">None</option>
          {look.lut?.startsWith('gradient:') && !custom?.some((p) => gradientId(p.stops) === look.lut) && (
            <option value={look.lut}>Custom palette</option>
          )}
          {!!custom?.length && (
            <optgroup label="Project palettes">
              {custom.map(({ name, stops }, i) => (
                <option key={i} value={gradientId(stops)}>
                  {name}
                </option>
              ))}
            </optgroup>
          )}
          <optgroup label="Included">
            {Object.entries(styles).map(([key, { name }]) => (
              <option key={key} value={key}>
                {name}
              </option>
            ))}
          </optgroup>
          {tables.length > 0 && (
            <optgroup label="Imported LUTs">
              {tables.map((a) => (
                <option key={a.id} value={a.id} disabled={!media(a)}>
                  {a.name.replace(/\.cube$/i, '')}
                </option>
              ))}
            </optgroup>
          )}
        </select>
      </div>
      {look.lut && (
        <SliderField
          label="Style strength"
          min={0}
          max={100}
          disabled={locked}
          value={look.lutAmount * 100}
          begin={() => {
            visit.current = Date.now()
          }}
          change={(n) => change((p) => setLook(p, id, { lutAmount: n / 100 }), 'lut' + id + visit.current)}
        />
      )}
    </>
  )
}
type PointProps = {
  /** What a point holds, such as volume. */
  name: string
  clip: Clip | AudioClip
  points: readonly { at: number }[]
  locked: boolean
  add: () => void
  remove: () => void
}
/** Buttons that add, delete and visit the points of a clip. */
export function PointRow({ name, clip, points, locked, add, remove }: PointProps) {
  const { time } = useClock()
  const project = useEditor((s) => s.history.project)
  const end = clipEnd(clip),
    local = time - clip.startUs
  const off = locked || time < clip.startUs || time >= end
  const current = pointAt(project, points, local)
  const half = frameUs(1, project.canvas.fps) / 2
  const seen = points.filter((l) => l.at >= 0 && clip.startUs + l.at < end)
  const previous = seen.findLast((l) => l.at < local - half),
    next = seen.find((l) => l.at > local + half)
  const go = (point?: { at: number }) => point && player.seek(clip.startUs + point.at)
  return (
    <div className="row key-row">
      <Button title={'Previous ' + name + ' point'} disabled={!previous} onClick={() => go(previous)}>
        <ChevronLeft />
      </Button>
      <Button size="sm" disabled={off || !!current} onClick={add}>
        <Diamond />
        Add {name} point
      </Button>
      <Button title={'Delete ' + name + ' point'} disabled={off || !current} onClick={remove}>
        <Trash2 />
      </Button>
      <Button title={'Next ' + name + ' point'} disabled={!next} onClick={() => go(next)}>
        <ChevronRight />
      </Button>
    </div>
  )
}
/** Volume at the playhead. Between two points the volume changes evenly. */
function VolumePoints({ clip, locked }: { clip: Clip | AudioClip; locked: boolean }) {
  const { time } = useClock()
  const local = time - clip.startUs
  const level = pointGain(clip, time)
  const put = (gain: number | null) => change((p) => setLevel(p, clip.id, local, gain))
  const graph = (
    <Graph
      name="Volume"
      clip={clip}
      points={clip.levels.map((l) => ({ at: l.at, value: 100 * l.gain }))}
      valueAt={(t) => 100 * pointGain(clip, t)}
      limits={[0, 200]}
      least={100}
      unit="%"
      locked={locked}
      move={(index, at, value, merge) => change((p) => moveLevel(p, clip.id, index, at, value / 100), merge)}
      add={(at, value) => change((p) => setLevel(p, clip.id, at, value / 100))}
    />
  )
  return (
    <>
      <NumberField
        key={local}
        label="Volume at playhead"
        unit="%"
        min={0}
        max={200}
        disabled={locked || local < 0 || time >= clipEnd(clip)}
        value={level * 100}
        commit={(n) => put(n / 100)}
      />
      <PointRow
        name="volume"
        clip={clip}
        points={clip.levels}
        locked={locked}
        add={() => put(level)}
        remove={() => put(null)}
      />
      {clip.levels.length > 0 && graph}
      <p className="hint">
        Add a point, move the playhead and change the volume there. The volume changes evenly between points.
      </p>
    </>
  )
}
export function RetimeTools({ clip, locked }: { clip: Clip | AudioClip; locked: boolean }) {
  return (
    <>
      <div className="field">
        <label htmlFor="gradual">Gradual speed</label>
        <select
          id="gradual"
          disabled={locked}
          value=""
          onChange={(e) => copyClip('ramp', e.target.value as Curve)}
        >
          <option value="">Choose…</option>
          {Object.entries(curves).map(([curve, label]) => (
            <option key={curve} value={curve}>
              {label}
            </option>
          ))}
        </select>
      </div>
      <VelocityEditor clip={clip} locked={locked} />
      <Button size="md" variant="outline" disabled={locked} onClick={() => copyClip('reverse')}>
        Play backwards
      </Button>
    </>
  )
}
export function SoundTools({ clip, locked }: { clip: Clip | AudioClip; locked: boolean }) {
  return (
    <>
      <label className="field check-field">
        Clearer voice
        <input
          type="checkbox"
          disabled={locked}
          checked={clip.clear}
          onChange={(e) => change((p) => setClear(p, clip.id, e.target.checked))}
        />
      </label>
      <div className="tool-buttons">
        <Button size="md" variant="outline" disabled={locked} onClick={() => copyClip('denoise')}>
          Remove noise
        </Button>
        <Button size="md" variant="outline" disabled={locked} onClick={evenOut}>
          Set a good volume
        </Button>
      </div>
      <VolumePoints clip={clip} locked={locked} />
      {clip.levels.length > 0 && (
        <Button
          size="md"
          variant="outline"
          disabled={locked}
          onClick={() => change((p) => setLevels(p, clip.id, []))}
        >
          Remove volume changes
        </Button>
      )}
    </>
  )
}
export function VideoTools({ asset, locked }: { asset: VideoAsset; locked: boolean }) {
  // Media entries are not part of the project, so a new history object signals a change.
  useEditor((s) => s.history)
  useEditor((s) => s.tool)
  const entry = media(asset)
  return (
    <div className="group tool-buttons">
      <h3>
        <Wand2 />
        Video tools
      </h3>
      <Button size="md" variant="outline" disabled={locked || !entry} onClick={() => copyClip('background')}>
        Remove background
      </Button>
      <Button size="md" variant="outline" disabled={locked || !entry} onClick={() => copyClip('steady')}>
        Steady the shot
      </Button>
      <Button size="md" variant="outline" disabled={locked || !entry} onClick={() => copyClip('freeze')}>
        Freeze this frame
      </Button>
      {entry?.light ? (
        <Button size="md" variant="outline" onClick={() => void removeLight(asset)}>
          Delete light copy
        </Button>
      ) : (
        <Button size="md" variant="outline" disabled={!entry} onClick={() => copyClip('light')}>
          Make a light copy
        </Button>
      )}
      {entry?.light && <p className="hint">The preview uses a light copy. Export uses the original.</p>}
    </div>
  )
}
export function FollowPanel({ locked }: { locked: boolean }) {
  const videos = useEditor((s) => s.timeline.videos).some((lane) => lane.visible && lane.spans.length)
  return (
    <div className="group">
      <Button size="md" variant="outline" disabled={locked || !videos} onClick={followObject}>
        <Crosshair />
        Follow an object
      </Button>
    </div>
  )
}
type GraphicProps = {
  graphic: Graphic
  canvas: Project['canvas']
  locked: boolean
  set: (patch: Partial<Title>) => void
}
export function GraphicPanel({ graphic, canvas, locked, set }: GraphicProps) {
  const { height } = canvas
  return (
    <>
      {(['width', 'height'] as const).map((side) => (
        <NumberField
          key={side}
          label={side === 'width' ? 'Shape width' : 'Shape height'}
          unit="px"
          min={0.005 * height}
          max={10 * height}
          disabled={locked}
          value={graphic[side] * height}
          commit={(n) => {
            const other = side === 'width' ? 'height' : 'width'
            // Pictures keep their proportions.
            const scale = graphic.kind === 'image' ? n / height / graphic[side] : 1
            const fit = Math.min(10, Math.max(0.005, graphic[other] * scale))
            set({ graphic: { ...graphic, [side]: n / height, [other]: fit } })
          }}
        />
      ))}
    </>
  )
}
