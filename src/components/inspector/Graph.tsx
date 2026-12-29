import { useRef, useState } from 'react'
import { useClock } from '../../hooks/useClock'
import { player } from '../../engine/playback/player'
import { clipEnd, frameUs, US } from '../../engine/timeline'
import { useEditor } from '../../stores/editor'
import type { AudioClip, Clip, TitleClip } from '../../types/project'

type GraphProps = {
  name: string
  clip: Clip | AudioClip | TitleClip
  points: readonly { at: number; value: number }[]
  /** Value at a timeline time. */
  valueAt: (t: number) => number
  /** Smallest and largest allowed value. */
  limits: readonly [number, number]
  /** Height that is always shown, so small changes do not look big. */
  least: number
  unit: string
  locked: boolean
  move: (index: number, at: number, value: number, merge: string) => void
  add: (at: number, value: number) => void
}
const [W, H, edge] = [240, 110, 8]
const samples = 120
/** A curve over the length of a clip. Points can be dragged, or moved with the arrow keys. */
export function Graph(props: GraphProps) {
  const { name, clip, points, valueAt, limits, least, unit, locked, move, add } = props
  const { time } = useClock()
  const fps = useEditor((s) => s.history.project.canvas.fps)
  const svg = useRef<SVGSVGElement>(null)
  const visit = useRef(0)
  // The scale stays as it is during a drag. Otherwise the point would run away from the pointer.
  const [held, hold] = useState<{ index: number; low: number; high: number } | null>(null)
  const length = clipEnd(clip) - clip.startUs
  const curve = Array.from({ length: samples + 1 }, (_, i) =>
    valueAt(clip.startUs + Math.min(length - 1, (i / samples) * length)),
  )
  const seen = [...curve, ...points.map((p) => p.value)]
  const [bottom, top] = [Math.min(...seen), Math.max(...seen)]
  const spare = Math.max(least - (top - bottom), 0.2 * (top - bottom)) / 2
  const low = held?.low ?? Math.max(limits[0], bottom - spare),
    high = held?.high ?? Math.min(limits[1], top + spare)
  const x = (at: number) => edge + (at / length) * (W - 2 * edge)
  const y = (value: number) => H - edge - ((value - low) / (high - low)) * (H - 2 * edge)
  const within = (value: number) => Math.min(limits[1], Math.max(limits[0], value))
  function spot(e: { clientX: number; clientY: number }) {
    const box = svg.current!.getBoundingClientRect()
    const part = (((e.clientX - box.left) / box.width) * W - edge) / (W - 2 * edge)
    const up = (H - edge - ((e.clientY - box.top) / box.height) * H) / (H - 2 * edge)
    return { at: Math.min(length, Math.max(0, part * length)), value: within(low + up * (high - low)) }
  }
  const shown = (value: number) => Math.round(value * 10) / 10 + unit
  const now = time - clip.startUs
  return (
    <div className="graph">
      <svg
        ref={svg}
        viewBox={`0 0 ${W} ${H}`}
        role="group"
        aria-label={name + ' graph'}
        onDoubleClick={(e) => {
          if (locked || e.target instanceof SVGCircleElement) return
          const { at, value } = spot(e)
          add(frameUs(Math.round(((clip.startUs + at) * fps) / US), fps) - clip.startUs, value)
        }}
      >
        <polyline points={curve.map((v, i) => x((i / samples) * length) + ',' + y(v)).join(' ')} />
        {now >= 0 && now < length && <line x1={x(now)} x2={x(now)} y1={0} y2={H} />}
        {points.map(({ at, value }, index) =>
          // After a trim, points outside the clip still shape the curve.
          at < 0 || at >= length ? null : (
            <circle
              key={index}
              cx={x(at)}
              cy={y(value)}
              r={5}
              tabIndex={locked ? undefined : 0}
              role="button"
              aria-label={`${name} point ${(at / US).toFixed(2)} s, ${shown(value)}`}
              onFocus={() => {
                visit.current = Date.now()
              }}
              onPointerDown={(e) => {
                if (locked) return
                e.currentTarget.setPointerCapture(e.pointerId)
                visit.current = Date.now()
                hold({ index, low, high })
                player.seek(clip.startUs + at)
              }}
              onPointerMove={(e) => {
                if (held?.index !== index) return
                const next = spot(e)
                move(index, next.at, next.value, 'graph' + clip.id + visit.current)
              }}
              onPointerUp={() => hold(null)}
              onPointerCancel={() => hold(null)}
              onKeyDown={(e) => {
                const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[
                  e.key
                ]
                if (!step || locked) return
                // The same keys move the playhead elsewhere.
                e.preventDefault()
                e.stopPropagation()
                const nextValue = within(value + (step[1]! * (high - low)) / 50)
                move(index, at + step[0]! * frameUs(1, fps), nextValue, 'graph' + clip.id + visit.current)
              }}
            />
          ),
        )}
      </svg>
      <div className="row justify-between">
        <span>{shown(low)}</span>
        <span>{shown(high)}</span>
      </div>
      <p className="hint">Drag a point to change its time and value. Double-click to add one.</p>
    </div>
  )
}
