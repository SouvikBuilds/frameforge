import { useRef, type PointerEvent } from 'react'
import { Check } from 'lucide-react'
import { useClock } from '../../hooks/useClock'
import { change, useEditor } from '../../stores/editor'
import {
  dragRatio,
  monitorBox,
  moveLayer,
  scaleControl,
  scaleLayer,
  type VisualSpan,
} from '../../engine/renderer/monitor'
import { Button } from '../ui/button'

type Props = { span: VisualSpan }
export function TransformHandles({ span }: Props) {
  const { time, playing } = useClock()
  const canvas = useEditor((s) => s.history.project.canvas)
  const total = useEditor((s) => s.timeline.total)
  const at = Math.min(time, total - 1)
  const frame = useRef<HTMLDivElement>(null)
  // During a transition two layers share the canvas and may have additional transforms.
  if (
    playing ||
    at < span.start ||
    at >= span.end ||
    (span.kind === 'media' && (at < span.start + span.lead || at >= span.end - span.tail))
  )
    return null
  const box = monitorBox(span, at, canvas)
  if (!box) return null
  const { pivot, angle, scale, target } = box
  const { width, height } = canvas
  const px = pivot.x + target.x * scale,
    py = pivot.y + target.y * scale
  const percent = (n: number) => n * 100 + '%'
  function start(e: PointerEvent<HTMLDivElement>) {
    if (e.button !== 0 || !e.isPrimary) return
    const rect = frame.current!.getBoundingClientRect()
    const resize = (e.target as HTMLElement).hasAttribute('data-corner')
    const x = e.clientX - rect.left - (pivot.x * rect.width) / width
    const y = e.clientY - rect.top - (pivot.y * rect.height) / height
    const value = scaleControl(span).value
    const merge = 'transform' + crypto.randomUUID()
    const node = e.currentTarget
    node.setPointerCapture(e.pointerId)
    node.onpointermove = (ev) => {
      if (ev.pointerId !== e.pointerId) return
      const dx = ev.clientX - e.clientX,
        dy = ev.clientY - e.clientY
      change(
        (p) =>
          resize
            ? scaleLayer(p, span, value * dragRatio(x, y, dx, dy))
            : moveLayer(p, span, dx / rect.width, dy / rect.height),
        merge,
      )
    }
    node.onlostpointercapture = () => {
      node.onpointermove = null
      node.onlostpointercapture = null
    }
  }
  return (
    <div className="monitor-clip">
      <div className="monitor-overlay" ref={frame} onDoubleClick={(e) => e.stopPropagation()}>
        <div
          className="layer-bounds"
          title="Drag to move · Drag a corner to scale"
          onPointerDown={start}
          style={{
            left: percent(px / width),
            top: percent(py / height),
            width: percent((target.w * scale) / width),
            height: percent((target.h * scale) / height),
            transformOrigin: percent(-target.x / target.w) + ' ' + percent(-target.y / target.h),
            transform: 'rotate(' + angle + 'rad)',
          }}
        >
          {['nw', 'ne', 'se', 'sw'].map((corner) => (
            <i key={corner} data-corner={corner} />
          ))}
        </div>
      </div>
    </div>
  )
}

export function ScaleBar({ span, close }: Props & { close: () => void }) {
  const { min, max, value, label } = scaleControl(span)
  const merge = useRef('')
  const begin = () => {
    merge.current = 'scale' + crypto.randomUUID()
  }
  // Equal travel per doubling keeps fine control around 100% even at 20x maximum.
  return (
    <div className="scale-bar row">
      <span>{label}</span>
      <input
        aria-label="Scale selected layer"
        type="range"
        min={Math.log(min)}
        max={Math.log(max)}
        step="any"
        value={Math.log(value)}
        aria-valuetext={+(value * 100).toFixed(1) + '%'}
        onFocus={begin}
        onPointerDown={begin}
        onChange={(e) => change((p) => scaleLayer(p, span, Math.exp(+e.target.value)), merge.current)}
      />
      <b>{+(value * 100).toFixed(1)}%</b>
      <Button title="Finish resizing" onClick={close}>
        <Check />
      </Button>
    </div>
  )
}
