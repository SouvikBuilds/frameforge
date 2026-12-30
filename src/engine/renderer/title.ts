import { fonts } from '../../config/fonts'
import type { Graphic, Title } from '../../types/project'
import type { State } from '../timeline'
import { pictures } from './resources'
import { trace } from './shapes'
type Surface = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D
export type TitleState = { title: Title; localUs: number; durationUs: number; pose: State }

const boxWidth = 0.9
const lineHeight = 1.2
/** Breaks at spaces, then inside any word that is wider than the box. Typed line breaks are kept. */
export function wrap(text: string, width: number, measure: (s: string) => number) {
  const lines: string[] = []
  for (const paragraph of text.split(/\r\n|\r|\n/)) {
    let line = ''
    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      const joined = line ? line + ' ' + word : word
      if (measure(joined) <= width) {
        line = joined
        continue
      }
      if (line) lines.push(line)
      line = ''
      if (measure(word) <= width) {
        line = word
        continue
      }
      // Split by grapheme, so emoji and combining marks stay whole.
      for (const { segment } of new Intl.Segmenter().segment(word)) {
        if (line && measure(line + segment) > width) {
          lines.push(line)
          line = ''
        }
        line += segment
      }
    }
    lines.push(line)
  }
  return lines
}
const ease = (n: number) => 1 - (1 - n) ** 3
/**
 * State of a title at a time inside its clip. Both animations shrink together when the clip is
 * shorter than their sum, so an entrance always finishes before the exit starts.
 */
export function animate(title: Title, localUs: number, durationUs: number) {
  const state = { opacity: 1, shift: 0, scale: 1, words: 1 }
  const { enter, exit } = title
  const wanted = (enter.type === 'none' ? 0 : enter.us) + (exit.type === 'none' ? 0 : exit.us)
  const fit = Math.min(1, durationUs / Math.max(1, wanted))
  const apply = ({ type, us }: Title['enter'], elapsed: number, direction: number) => {
    const length = us * fit
    if (type === 'none' || elapsed >= length) return
    if (type === 'words') {
      state.words = Math.min(state.words, Math.max(0, elapsed / length))
      return
    }
    const shown = ease(Math.max(0, elapsed / length))
    state.opacity *= shown
    if (type === 'slide') state.shift += direction * (1 - shown)
    if (type === 'zoom') state.scale *= 0.6 + 0.4 * shown
  }
  // Slides rise into place and keep rising on the way out.
  apply(enter, localUs, 1)
  apply(exit, durationUs - localUs, -1)
  return state
}
/** Draws the first part of the words. The word at the edge is partly visible. */
function drawWords(
  ctx: Surface,
  lines: string[],
  x: number,
  y: (i: number) => number,
  shown: number,
  stroke: boolean,
) {
  const put = (text: string, left: number, top: number) =>
    stroke ? ctx.strokeText(text, left, top) : ctx.fillText(text, left, top)
  if (shown >= 1) {
    lines.forEach((line, i) => put(line, x, y(i)))
    return
  }
  const count = lines.reduce((n, line) => n + (line.match(/\S+/g)?.length ?? 0), 0)
  const { textAlign, globalAlpha } = ctx
  let word = 0
  lines.forEach((line, i) => {
    const start =
      x - { left: 0, center: 0.5, right: 1 }[textAlign as Title['align']] * ctx.measureText(line).width
    ctx.textAlign = 'left'
    for (const match of line.matchAll(/\S+/g)) {
      ctx.globalAlpha = globalAlpha * Math.min(1, Math.max(0, shown * count - word++))
      if (ctx.globalAlpha) put(match[0], start + ctx.measureText(line.slice(0, match.index)).width, y(i))
    }
    ctx.textAlign = textAlign
  })
  ctx.globalAlpha = globalAlpha
}
/** Draws a shape or picture around the origin. */
function drawGraphic(ctx: Surface, { kind, width, height, assetId }: Graphic, title: Title, size: number) {
  const h = ctx.canvas.height,
    w = width * h,
    tall = height * h
  if (kind === 'image') {
    const picture = assetId && pictures.get(assetId)
    if (!picture) return
    // The whole picture fits in the box.
    const fit = Math.min(w / picture.width, tall / picture.height)
    const [pw, ph] = [picture.width * fit, picture.height * fit]
    ctx.drawImage(picture, -pw / 2, -ph / 2, pw, ph)
    return
  }
  ctx.beginPath()
  trace(ctx, kind, 0, 0, w, tall)
  ctx.fillStyle = title.color
  ctx.fill()
  if (!title.outline) return
  ctx.shadowColor = 'transparent'
  ctx.lineWidth = 2 * title.outline * size
  ctx.strokeStyle = title.outlineColor
  ctx.lineJoin = 'round'
  ctx.stroke()
}
// Shared text metrics and transform for the on-monitor controls and the compositor.
export function titleLayout(
  ctx: Surface,
  state: TitleState,
  w: number,
  h: number,
  animation = animate(state.title, state.localUs, state.durationUs),
) {
  const { title, pose } = state
  const { shift, scale } = animation
  const size = title.size * h,
    font = fonts[title.font]
  ctx.font = font.weight + ' ' + size + 'px ' + font.stack
  const lines = wrap(title.text, boxWidth * w, (s) => ctx.measureText(s).width)
  const side = { left: -0.5, center: 0, right: 0.5 }[title.align]
  const x = side * boxWidth * w
  const pivot = { x: w / 2 + (title.x + pose.x) * w, y: h / 2 + (title.y + pose.y + shift * 0.08) * h }
  const bounds = () => {
    const width = title.graphic
      ? title.graphic.width * h
      : Math.max(size / 2, ...lines.map((line) => ctx.measureText(line).width))
    const height = title.graphic ? title.graphic.height * h : lines.length * lineHeight * size
    return { x: title.graphic ? -width / 2 : x - (side + 0.5) * width, y: -height / 2, w: width, h: height }
  }
  return {
    size,
    lines,
    x,
    side,
    pivot,
    angle: (pose.rotation * Math.PI) / 180,
    scale: scale * pose.scale,
    bounds,
  }
}
let layer: OffscreenCanvasRenderingContext2D | null = null
/** Sizes and offsets are fractions of the canvas, so a title keeps its place at any resolution. */
export function drawTitle(target: Surface, state: TitleState) {
  const { title, localUs, durationUs, pose } = state
  const { width: w, height: h } = target.canvas
  const animation = animate(title, localUs, durationUs)
  const { opacity: shown, words } = animation
  const opacity = shown * pose.opacity
  if (opacity <= 0 || (title.graphic ? false : words <= 0 || !title.text.trim())) return
  // Overlapping parts are drawn solid on their own surface first, so they fade as one.
  const layered = title.outline > 0 || title.shadow > 0 || title.box > 0
  if (layered && (layer?.canvas.width !== w || layer.canvas.height !== h))
    layer = new OffscreenCanvas(w, h).getContext('2d')
  const ctx = layered ? layer : target
  if (!ctx) throw Error('Offscreen rendering unavailable.')
  if (layered) ctx.clearRect(0, 0, w, h)
  ctx.save()
  const { size, lines, x, side, pivot, angle, scale } = titleLayout(ctx, state, w, h, animation)
  ctx.textBaseline = 'middle'
  ctx.textAlign = title.align
  if (!layered) ctx.globalAlpha = opacity
  ctx.translate(pivot.x, pivot.y)
  ctx.rotate(angle)
  ctx.scale(scale, scale)
  const y = (i: number) => (i - (lines.length - 1) / 2) * lineHeight * size
  if (title.graphic) {
    if (title.shadow > 0) {
      ctx.shadowColor = 'rgb(0 0 0 / ' + title.shadow + ')'
      ctx.shadowBlur = 0.25 * size * scale
      ctx.shadowOffsetY = 0.05 * size * scale
    }
    // A shape that enters word by word grows from its left side.
    if (words < 1) {
      const wide = title.graphic.width * h
      ctx.beginPath()
      ctx.rect(-wide, -10 * h, (0.5 + words) * wide, 20 * h)
      ctx.clip()
    }
    drawGraphic(ctx, title.graphic, title, size)
  }
  if (!title.graphic && title.box > 0) {
    const width = Math.max(...lines.map((line) => ctx.measureText(line).width)),
      height = lines.length * lineHeight * size,
      pad = 0.35 * size
    ctx.globalAlpha = title.box * words
    ctx.fillStyle = title.boxColor
    ctx.beginPath()
    ctx.roundRect(
      x - (side + 0.5) * width - pad,
      -height / 2 - pad / 2,
      width + 2 * pad,
      height + pad,
      0.2 * size,
    )
    ctx.fill()
    ctx.globalAlpha = 1
  }
  if (!title.graphic && title.shadow > 0) {
    // Canvas shadows ignore the current scale.
    ctx.shadowColor = 'rgb(0 0 0 / ' + title.shadow + ')'
    ctx.shadowBlur = 0.25 * size * scale
    ctx.shadowOffsetY = 0.05 * size * scale
  }
  if (!title.graphic && title.outline > 0) {
    ctx.strokeStyle = title.outlineColor
    ctx.lineJoin = 'round'
    ctx.lineWidth = 2 * title.outline * size
    drawWords(ctx, lines, x, y, words, true)
    ctx.shadowColor = 'transparent'
  }
  if (!title.graphic) {
    ctx.fillStyle = title.color
    drawWords(ctx, lines, x, y, words, false)
  }
  ctx.restore()
  if (!layered) return
  target.save()
  target.globalAlpha = opacity
  target.drawImage(ctx.canvas, 0, 0)
  target.restore()
}
