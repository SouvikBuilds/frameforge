import { clamp, setTitle, setVisual, type MediaSpan, type TitleSpan } from '../timeline'
import type { Project } from '../../types/project'
import { place, titleAt, visualAt } from './compose'
import { titleLayout } from './title'

export type VisualSpan = MediaSpan | TitleSpan
type Size = { width: number; height: number }
let measure: OffscreenCanvasRenderingContext2D | null = null
export function monitorBox(span: VisualSpan, time: number, { width, height }: Size) {
  if (span.kind === 'media')
    return place(span.asset.width, span.asset.height, visualAt(span.clip, time), width, height)
  measure ??= new OffscreenCanvas(1, 1).getContext('2d')
  if (!measure) return
  const { pivot, angle, scale, bounds } = titleLayout(measure, titleAt(span.clip, time), width, height)
  return { pivot, angle, scale, target: bounds() }
}

/** Project the drag onto the original ray from the anchor, so the grab point never jumps. */
export function dragRatio(x: number, y: number, dx: number, dy: number) {
  const squared = x * x + y * y
  return squared < 1 ? 1 : Math.max(0, 1 + (x * dx + y * dy) / squared)
}

export function scaleControl(span: VisualSpan) {
  if (span.kind === 'media') return { value: span.clip.visual.scale, min: 0.01, max: 20, label: 'Scale' }
  const { size, graphic } = span.clip.title
  if (!graphic) return { value: size, min: 0.01, max: 1, label: 'Text height' }
  const ratio = graphic.width / graphic.height
  return {
    value: graphic.height,
    min: Math.max(0.005, 0.005 / ratio),
    max: Math.min(10, 10 / ratio),
    label: 'Height',
  }
}

export function scaleLayer(project: Project, span: VisualSpan, requested: number) {
  const { min, max } = scaleControl(span)
  const value = clamp(requested, min, max)
  if (span.kind === 'media') return setVisual(project, span.clip.id, { scale: value })
  const { graphic } = span.clip.title
  setTitle(
    project,
    span.clip.id,
    graphic
      ? {
          graphic: {
            ...graphic,
            height: value,
            width: clamp((value * graphic.width) / graphic.height, 0.005, 10),
          },
        }
      : { size: value },
  )
}

export function moveLayer(project: Project, span: VisualSpan, dx: number, dy: number) {
  const limit = span.kind === 'media' ? 10 : 2
  const { x, y } = span.kind === 'media' ? span.clip.visual : span.clip.title
  const patch = { x: clamp(x + dx, -limit, limit), y: clamp(y + dy, -limit, limit) }
  if (span.kind === 'media') setVisual(project, span.clip.id, patch)
  else setTitle(project, span.clip.id, patch)
}
