import type { Clip, Look, Project, TitleClip, Visual } from '../../types/project'
import { poseAt } from '../timeline'
import { grade, isPlain } from './grade'
import { drawTitle, type TitleState } from './title'
type Surface = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D
type Picture = HTMLVideoElement | HTMLCanvasElement | OffscreenCanvas
type Shown = { image: Picture; visual: Visual; look: Look }
export type Drawable = Shown | { outgoing: Shown; incoming: Shown; progress: number } | TitleState

/** A clip's picture as it looks at a timeline time. */
export function shownAt(image: Picture, clip: Clip, t: number): Shown {
  const { visual, look } = clip,
    pose = poseAt(clip, t)
  const moved = {
    ...visual,
    scale: visual.scale * pose.scale,
    x: visual.x + pose.x,
    y: visual.y + pose.y,
  }
  return { image, visual: moved, look }
}
export const titleAt = (clip: TitleClip, t: number): TitleState => ({
  title: clip.title,
  localUs: t - clip.startUs,
  durationUs: clip.durationUs,
  pose: poseAt(clip, t),
})

/**
 * Places a source on the canvas. The crop masks the fitted picture without rescaling it. Scale and
 * rotation turn around the anchor, so moving the anchor alone never shifts an untransformed layer.
 */
export function place(width: number, height: number, v: Visual, w: number, h: number) {
  const fit = v.fit === 'fill' ? Math.max(w / width, h / height) : Math.min(w / width, h / height)
  const dw = width * fit,
    dh = height * fit
  const { left, top, right, bottom } = v.crop
  const keepX = 1 - left - right,
    keepY = 1 - top - bottom
  return {
    pivot: { x: w / 2 + v.x * w + (v.anchorX - 0.5) * dw, y: h / 2 + v.y * h + (v.anchorY - 0.5) * dh },
    angle: (v.rotation * Math.PI) / 180,
    scale: v.scale,
    source: { x: left * width, y: top * height, w: keepX * width, h: keepY * height },
    // Relative to the pivot, before rotation and scale.
    target: { x: (left - v.anchorX) * dw, y: (top - v.anchorY) * dh, w: keepX * dw, h: keepY * dh },
  }
}
function drawPicture(ctx: Surface, { image, visual, look }: Shown, level = 1) {
  const { width: w, height: h } = ctx.canvas
  const width = 'videoWidth' in image ? image.videoWidth : image.width
  const height = 'videoHeight' in image ? image.videoHeight : image.height
  if (!width || !height || !(visual.opacity * level)) return
  const { pivot, angle, scale, source: s, target: d } = place(width, height, visual, w, h)
  const picture = isPlain(look) ? image : grade(image, width, height, look)
  ctx.save()
  ctx.globalAlpha = visual.opacity * level
  ctx.translate(pivot.x, pivot.y)
  ctx.rotate(angle)
  ctx.scale(scale, scale)
  ctx.drawImage(picture, s.x, s.y, s.w, s.h, d.x, d.y, d.w, d.h)
  ctx.restore()
}
let scratch: OffscreenCanvasRenderingContext2D | null = null
/**
 * Adds both pictures in proportion on a transparent surface, then places the result. The layers below show
 * through only where the clips themselves are transparent, so nothing darkens halfway.
 */
function drawDissolve(ctx: Surface, outgoing: Shown, incoming: Shown, progress: number) {
  const { width, height } = ctx.canvas
  if (scratch?.canvas.width !== width || scratch.canvas.height !== height)
    scratch = new OffscreenCanvas(width, height).getContext('2d')
  if (!scratch) throw Error('Offscreen rendering unavailable.')
  scratch.globalCompositeOperation = 'source-over'
  scratch.clearRect(0, 0, width, height)
  drawPicture(scratch, outgoing, 1 - progress)
  scratch.globalCompositeOperation = 'lighter'
  drawPicture(scratch, incoming, progress)
  ctx.drawImage(scratch.canvas, 0, 0)
}
/** Clears to the background and draws layers from bottom to top. Used by preview and export. */
export function compose(ctx: Surface, layers: readonly Drawable[], settings: Project['canvas']) {
  ctx.fillStyle = settings.background
  ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height)
  for (const layer of layers) {
    if ('title' in layer) drawTitle(ctx, layer)
    else if ('outgoing' in layer) drawDissolve(ctx, layer.outgoing, layer.incoming, layer.progress)
    else drawPicture(ctx, layer)
  }
}
