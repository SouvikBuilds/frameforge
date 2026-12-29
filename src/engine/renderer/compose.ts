import type { Project, Title, Visual } from '../../types/project'
import { drawTitle } from './title'
type Surface = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D
type Picture = HTMLVideoElement | HTMLCanvasElement | OffscreenCanvas
export type Drawable =
  { image: Picture; visual: Visual } | { title: Title; localUs: number; durationUs: number }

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
/** Clears to the background and draws layers from bottom to top. Used by preview and export. */
export function compose(ctx: Surface, layers: readonly Drawable[], settings: Project['canvas']) {
  const { width: w, height: h } = ctx.canvas
  ctx.fillStyle = settings.background
  ctx.fillRect(0, 0, w, h)
  for (const layer of layers) {
    if ('title' in layer) {
      drawTitle(ctx, layer.title, layer.localUs, layer.durationUs)
      continue
    }
    const { image, visual } = layer
    const width = 'videoWidth' in image ? image.videoWidth : image.width
    const height = 'videoHeight' in image ? image.videoHeight : image.height
    if (!width || !height || !visual.opacity) continue
    const { pivot, angle, scale, source: s, target: d } = place(width, height, visual, w, h)
    ctx.save()
    ctx.globalAlpha = visual.opacity
    ctx.translate(pivot.x, pivot.y)
    ctx.rotate(angle)
    ctx.scale(scale, scale)
    ctx.drawImage(image, s.x, s.y, s.w, s.h, d.x, d.y, d.w, d.h)
    ctx.restore()
  }
}
