import type { BlendMode, Clip, Look, Mask, Project, TitleClip, Transition, Visual } from '../../types/project'
import { lookAt, poseAt } from '../timeline'
import { grade, isPlain } from './grade'
import { masked } from './shapes'
import { drawTitle, type TitleState } from './title'
type Surface = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D
type Picture = HTMLVideoElement | HTMLCanvasElement | OffscreenCanvas
type Shown = {
  image: Picture
  visual: Visual
  look: Look
  effect: Clip['effect']
  blend: BlendMode
  mask: Mask | null
}
type Joined = { outgoing: Shown; incoming: Shown; progress: number; kind: Transition }
export type Drawable = Shown | Joined | TitleState

/** A clip's picture as it looks at a timeline time. */
export function visualAt(clip: Clip, t: number): Visual {
  const { visual } = clip,
    pose = poseAt(clip, t)
  return {
    ...visual,
    scale: visual.scale * pose.scale,
    x: visual.x + pose.x,
    y: visual.y + pose.y,
    rotation: visual.rotation + pose.rotation,
    opacity: visual.opacity * pose.opacity,
  }
}
export function shownAt(image: Picture, clip: Clip, t: number): Shown {
  const { blend, mask, effect } = clip
  return { image, visual: visualAt(clip, t), look: lookAt(clip, t), effect, blend, mask }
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
function drawPicture(ctx: Surface, { image, visual, look, mask, effect }: Shown, level = 1) {
  const { width: w, height: h } = ctx.canvas
  const width = 'videoWidth' in image ? image.videoWidth : image.width
  const height = 'videoHeight' in image ? image.videoHeight : image.height
  if (!width || !height || !(visual.opacity * level)) return
  const { pivot, angle, scale, source: s, target: d } = place(width, height, visual, w, h)
  const graded = isPlain(look) && !effect?.strength ? image : grade(image, width, height, look, effect)
  const picture = mask ? masked(graded, mask, width, height) : graded
  ctx.save()
  ctx.globalAlpha = visual.opacity * level
  ctx.translate(pivot.x, pivot.y)
  ctx.rotate(angle)
  ctx.scale(scale, scale)
  ctx.drawImage(picture, s.x, s.y, s.w, s.h, d.x, d.y, d.w, d.h)
  ctx.restore()
}
const smooth = (n: number) => n * n * (3 - 2 * n)
/** Draws a picture inside the canvas area after moving and scaling that area around its centre. */
function drawFrame(ctx: Surface, shown: Shown, { x = 0, scale = 1, level = 1 }) {
  const { width, height } = ctx.canvas
  ctx.save()
  ctx.translate(x, 0)
  ctx.beginPath()
  ctx.rect(0, 0, width, height)
  ctx.clip()
  ctx.translate(width / 2, height / 2)
  ctx.scale(scale, scale)
  ctx.translate(-width / 2, -height / 2)
  drawPicture(ctx, shown, level)
  ctx.restore()
}
/** Adds both pictures in proportion, so nothing darkens halfway. */
function crossfade(ctx: Surface, { outgoing, incoming, progress }: Joined, zoom = 0) {
  const n = smooth(progress)
  drawFrame(ctx, outgoing, { level: 1 - progress, scale: 1 + zoom * n })
  ctx.globalCompositeOperation = 'lighter'
  drawFrame(ctx, incoming, { level: progress, scale: 1 + zoom * (1 - n) })
}
/** Fades the picture to a color and back. Transparent parts stay transparent. */
function throughColor(ctx: Surface, { outgoing, incoming, progress }: Joined, color: string) {
  drawPicture(ctx, progress < 0.5 ? outgoing : incoming)
  ctx.globalCompositeOperation = 'source-atop'
  ctx.globalAlpha = 1 - Math.abs(2 * progress - 1)
  ctx.fillStyle = color
  ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height)
}
/** Shows the incoming picture inside an area and the outgoing one everywhere else. */
function reveal(ctx: Surface, { outgoing, incoming }: Joined, area: () => void) {
  drawPicture(ctx, outgoing)
  ctx.beginPath()
  area()
  ctx.clip()
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height)
  drawPicture(ctx, incoming)
}
const drawTransition: Record<Transition, (ctx: Surface, joined: Joined) => void> = {
  dissolve: (ctx, joined) => crossfade(ctx, joined),
  zoom: (ctx, joined) => crossfade(ctx, joined, 0.5),
  black: (ctx, joined) => throughColor(ctx, joined, '#000000'),
  white: (ctx, joined) => throughColor(ctx, joined, '#ffffff'),
  wipe: (ctx, joined) =>
    reveal(ctx, joined, () => ctx.rect(0, 0, joined.progress * ctx.canvas.width, ctx.canvas.height)),
  blinds(ctx, joined) {
    const { width, height } = ctx.canvas
    reveal(ctx, joined, () => {
      for (let i = 0; i < 8; i++) ctx.rect(0, (i * height) / 8, width, (smooth(joined.progress) * height) / 8)
    })
  },
  split(ctx, joined) {
    const { width, height } = ctx.canvas
    const w = smooth(joined.progress) * width
    reveal(ctx, joined, () => ctx.rect((width - w) / 2, 0, w, height))
  },
  diagonal(ctx, joined) {
    const { width, height } = ctx.canvas
    const n = 2 * smooth(joined.progress)
    reveal(ctx, joined, () => {
      ctx.moveTo(0, 0)
      ctx.lineTo(n * width, 0)
      ctx.lineTo(0, n * height)
      ctx.closePath()
    })
  },
  circle(ctx, joined) {
    const { width, height } = ctx.canvas
    const radius = (smooth(joined.progress) * Math.hypot(width, height)) / 2
    reveal(ctx, joined, () => ctx.arc(width / 2, height / 2, radius, 0, 2 * Math.PI))
  },
  push(ctx, { outgoing, incoming, progress }) {
    const { width } = ctx.canvas,
      x = Math.round(smooth(progress) * width)
    drawFrame(ctx, outgoing, { x: -x })
    drawFrame(ctx, incoming, { x: width - x })
  },
}
let scratch: OffscreenCanvasRenderingContext2D | null = null
/**
 * Draws a transition on a transparent surface, then places the result. The layers below show through only
 * where the clips themselves are transparent.
 */
function drawJoined(ctx: Surface, joined: Joined) {
  const { width, height } = ctx.canvas
  if (scratch?.canvas.width !== width || scratch.canvas.height !== height)
    scratch = new OffscreenCanvas(width, height).getContext('2d')
  if (!scratch) throw Error('Offscreen rendering unavailable.')
  scratch.clearRect(0, 0, width, height)
  scratch.save()
  drawTransition[joined.kind](scratch, joined)
  scratch.restore()
  ctx.drawImage(scratch.canvas, 0, 0)
}
const blendOf = (layer: Drawable) => {
  if ('title' in layer) return 'normal'
  // During a transition the clip that covers more of it decides.
  if ('outgoing' in layer) return (layer.progress < 0.5 ? layer.outgoing : layer.incoming).blend
  return layer.blend
}
/** Clears to the background and draws layers from bottom to top. Used by preview and export. */
export function compose(ctx: Surface, layers: readonly Drawable[], settings: Project['canvas']) {
  ctx.fillStyle = settings.background
  ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height)
  layers.forEach((layer, i) => {
    const blend = blendOf(layer)
    ctx.save()
    // The bottom layer has nothing to blend with. Multiplying with the background would hide it.
    if (i && blend !== 'normal') ctx.globalCompositeOperation = blend
    if ('title' in layer) drawTitle(ctx, layer)
    else if ('outgoing' in layer) drawJoined(ctx, layer)
    else drawPicture(ctx, layer)
    ctx.restore()
  })
}
