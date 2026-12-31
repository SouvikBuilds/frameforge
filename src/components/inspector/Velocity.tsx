import { useMemo, useRef, useState, type PointerEvent } from 'react'
import { ChartSpline, ChevronDown, Plus, RotateCcw, Trash2 } from 'lucide-react'
import { copyClip, useEditor } from '../../stores/editor'
import { appliedRamp, curves, velocityAt, velocityPreset, warp, type Curve } from '../../engine/tools/retime'
import { player } from '../../engine/playback/player'
import { US } from '../../engine/timeline'
import { useClock } from '../../hooks/useClock'
import type { Clip, AudioClip, Ramp, Velocity } from '../../types/project'
import { Button } from '../ui/button'
import { NumberField } from './fields'

type Props = { clip: Clip | AudioClip; locked: boolean }
type Point = Velocity['points'][number]
const x = (at: number) => 34 + 228 * at
const y = (speed: number) => 72 - Math.log2(speed) * 30
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value))
const round = (value: number) => Math.round(value * 10000) / 10000

export function VelocityEditor({ clip, locked }: Props) {
  const asset = useEditor((s) => s.history.project.assets.find((a) => a.id === clip.assetId))
  const saved = appliedRamp(clip, asset)
  const [open, setOpen] = useState(!!saved)
  return (
    <>
      <Button
        className="velocity-toggle"
        size="md"
        variant="outline"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <ChartSpline />
        Velocity graph
        <ChevronDown />
      </Button>
      <div hidden={!open}>
        <CurvePanel
          key={[clip.assetId, clip.inUs, clip.outUs].join('-')}
          clip={clip}
          locked={locked}
          saved={saved}
        />
      </div>
    </>
  )
}

function CurvePanel({ clip, locked, saved }: Props & { saved?: Ramp }) {
  const [curve, setCurve] = useState<Velocity>(() => saved?.curve ?? velocityPreset('flat'))
  const [selected, select] = useState(() => Math.floor(curve.points.length / 2))
  const svg = useRef<SVGSVGElement>(null)
  const drag = useRef<{ index: number; id: number; x: number; y: number; moved: boolean } | null>(null)
  const { time } = useClock()
  const original = useMemo(() => saved && warp(saved.curve, 1), [saved])
  const fraction = (time - clip.startUs) / clip.durationUs
  const position = original ? original.toSource(original.total * fraction) : fraction
  const length = (saved ? saved.toUs - saved.fromUs : clip.outUs - clip.inUs) / US
  const total = useMemo(() => warp(curve, length).total, [curve, length]) / clip.speed
  const { points } = curve
  const point = points[selected]!
  const end = points.length - 1
  const fixed = selected === 0 || selected === end
  const full = points.length >= 24
  const preview = useMemo(
    () => Array.from({ length: 229 }, (_, i) => x(i / 228) + ',' + y(velocityAt(curve, i / 228))).join(' '),
    [curve],
  )
  const modified = JSON.stringify(curve) !== JSON.stringify(saved?.curve ?? velocityPreset('flat'))
  const update = (next: Velocity, index: number) => {
    setCurve(next)
    select(index)
  }
  function move(index: number, patch: Partial<Point>) {
    const prev = points[index]!
    const at =
      index === 0 || index === end || patch.at === undefined
        ? prev.at
        : clamp(round(patch.at), points[index - 1]!.at + 0.01, points[index + 1]!.at - 0.01)
    const speed = clamp(Math.round((patch.speed ?? prev.speed) * 100) / 100, 0.25, 4)
    update({ ...curve, points: points.map((p, i) => (i === index ? { at, speed } : p)) }, index)
  }
  function add(at: number, speed?: number) {
    if (full || locked) return
    at = round(at)
    if (at <= 0 || at >= 1 || points.some((p) => Math.abs(p.at - at) < 0.0099999)) {
      if (speed !== undefined) return
      // At an existing point, make room in the widest segment.
      let gap = 0
      for (let i = 1; i <= end; i++) {
        const width = points[i]!.at - points[i - 1]!.at
        if (width > gap) {
          gap = width
          at = round(points[i - 1]!.at + width / 2)
        }
      }
    }
    const next = { at, speed: speed ?? Math.round(100 * velocityAt(curve, at)) / 100 }
    const list = [...points, next].sort((a, b) => a.at - b.at)
    update({ ...curve, points: list }, list.indexOf(next))
  }
  function remove(index: number) {
    if (index > 0 && index < end && !locked)
      update({ ...curve, points: points.filter((_, i) => i !== index) }, index - 1)
  }
  function spot(e: PointerEvent<SVGElement>) {
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.current!.getScreenCTM()!.inverse())
    return { at: (p.x - 34) / 228, speed: clamp(Math.round(100 * 2 ** ((72 - p.y) / 30)) / 100, 0.25, 4) }
  }
  // A fast drag can finish over the graph before the handle gets its last move.
  function track(e: PointerEvent<SVGSVGElement>) {
    const active = drag.current
    if (locked || !active || active.id !== e.pointerId) return
    if (!active.moved && active.x === e.clientX && active.y === e.clientY) return
    active.moved = true
    move(active.index, spot(e))
  }
  function endDrag(e: PointerEvent<SVGSVGElement>) {
    if (drag.current?.id === e.pointerId) drag.current = null
  }
  function seek(at: number) {
    const t = original ? original.toOut(at) / original.total : at
    player.seek(clip.startUs + Math.min(clip.durationUs - 1, Math.round(t * clip.durationUs)))
  }
  return (
    <div className="graph velocity">
      <div className="field">
        <select
          aria-label="Velocity preset"
          disabled={locked}
          value=""
          onChange={(e) => {
            const next = velocityPreset(e.target.value as Curve | 'flat')
            update(next, Math.floor(next.points.length / 2))
          }}
        >
          <option value="">Presets…</option>
          <option value="flat">Flat</option>
          {Object.entries(curves).map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </select>
        <select
          aria-label="Velocity interpolation"
          disabled={locked}
          value={curve.interpolation}
          onChange={(e) => setCurve({ ...curve, interpolation: e.target.value as Velocity['interpolation'] })}
        >
          <option value="smooth">Smooth</option>
          <option value="linear">Linear</option>
        </select>
      </div>
      <svg
        ref={svg}
        viewBox="0 0 274 144"
        role="group"
        aria-label="Velocity graph"
        onPointerDown={(e) => {
          if (!locked && !drag.current && e.button === 0 && e.target === e.currentTarget) {
            const p = spot(e)
            add(p.at, p.speed)
          }
        }}
        onPointerMove={track}
        onPointerUp={(e) => {
          track(e)
          endDrag(e)
        }}
        onPointerCancel={endDrag}
        onLostPointerCapture={endDrag}
        onPointerLeave={endDrag}
      >
        <g pointerEvents="none">
          {[4, 2, 1, 0.5, 0.25].map((v) => (
            <g key={v}>
              <text x="4" y={y(v) + 3}>
                {v}×
              </text>
              <line className={v === 1 ? 'normal-speed' : 'guide'} x1={x(0)} x2={x(1)} y1={y(v)} y2={y(v)} />
            </g>
          ))}
          <polygon points={x(0) + ',132 ' + preview + ' ' + x(1) + ',132'} />
          <polyline points={preview} />
          {fraction >= 0 && fraction < 1 && (
            <line className="velocity-head" x1={x(position)} x2={x(position)} y1="5" y2="139" />
          )}
        </g>
        {points.map((p, i) => (
          <circle
            key={i}
            cx={x(p.at)}
            cy={y(p.speed)}
            r={selected === i ? 6 : 5}
            tabIndex={locked ? undefined : 0}
            role="button"
            aria-pressed={selected === i}
            aria-label={`Velocity point ${i + 1}, ${+(100 * p.at).toFixed(2)}%, ${p.speed}×`}
            onFocus={() => select(i)}
            onPointerDown={(e) => {
              if (locked || drag.current || e.button !== 0) return
              e.currentTarget.setPointerCapture(e.pointerId)
              drag.current = { index: i, id: e.pointerId, x: e.clientX, y: e.clientY, moved: false }
              select(i)
              seek(p.at)
            }}
            onKeyDown={(e) => {
              if (locked) return
              const dx = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0
              const dy = e.key === 'ArrowUp' ? 1 : e.key === 'ArrowDown' ? -1 : 0
              if (dx || dy) move(i, { at: p.at + dx / 100, speed: p.speed + dy * (e.shiftKey ? 0.25 : 0.01) })
              else if (e.key === 'Backspace' || e.key === 'Delete') remove(i)
              else if (e.key === 'Enter' || e.key === ' ') seek(p.at)
              else return
              e.preventDefault()
              e.stopPropagation()
            }}
          />
        ))}
      </svg>
      <div className="row justify-between">
        <span>Source · {length.toFixed(2)} s</span>
        <span>Result ≈ {total.toFixed(2)} s</span>
      </div>
      <p className="hint">
        Click to add a point. Drag it sideways for timing or up and down for speed. Multipliers apply on top
        of the clip’s {+clip.speed.toFixed(3)}× speed.
      </p>
      <div className="row justify-between">
        <Button size="sm" disabled={locked || full} onClick={() => add(position)}>
          <Plus />
          Add point
        </Button>
        <Button title="Delete velocity point" disabled={locked || fixed} onClick={() => remove(selected)}>
          <Trash2 />
        </Button>
        <Button
          title="Revert graph edits"
          disabled={locked || !modified}
          onClick={() => {
            const next = saved?.curve ?? velocityPreset('flat')
            update(next, Math.floor(next.points.length / 2))
          }}
        >
          <RotateCcw />
        </Button>
      </div>
      <NumberField
        label="Source position"
        unit="%"
        value={100 * point.at}
        disabled={locked || fixed}
        min={0}
        max={100}
        commit={(v) => move(selected, { at: v / 100 })}
      />
      <NumberField
        label="Point speed"
        unit="×"
        value={point.speed}
        disabled={locked}
        min={0.25}
        max={4}
        commit={(speed) => move(selected, { speed })}
      />
      <Button
        size="md"
        variant="default"
        className="w-full"
        disabled={locked || !modified}
        onClick={() => copyClip('ramp', curve)}
      >
        {saved ? 'Update velocity' : 'Apply velocity'}
      </Button>
    </div>
  )
}
