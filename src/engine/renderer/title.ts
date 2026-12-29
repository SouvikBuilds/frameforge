import { fonts } from '../../config/fonts'
import type { Title } from '../../types/project'
type Surface = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D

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
  const state = { opacity: 1, shift: 0, scale: 1 }
  const { enter, exit } = title
  const wanted = (enter.type === 'none' ? 0 : enter.us) + (exit.type === 'none' ? 0 : exit.us)
  const fit = Math.min(1, durationUs / Math.max(1, wanted))
  const apply = ({ type, us }: Title['enter'], elapsed: number, direction: number) => {
    const length = us * fit
    if (type === 'none' || elapsed >= length) return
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
/** Sizes and offsets are fractions of the canvas, so a title keeps its place at any resolution. */
export function drawTitle(ctx: Surface, title: Title, localUs: number, durationUs: number) {
  const { width: w, height: h } = ctx.canvas
  const { opacity, shift, scale } = animate(title, localUs, durationUs)
  if (opacity <= 0 || !title.text.trim()) return
  const size = title.size * h,
    font = fonts[title.font]
  ctx.save()
  ctx.font = font.weight + ' ' + size + 'px ' + font.stack
  ctx.textBaseline = 'middle'
  ctx.textAlign = title.align
  ctx.fillStyle = title.color
  ctx.globalAlpha = opacity
  const lines = wrap(title.text, boxWidth * w, (s) => ctx.measureText(s).width)
  ctx.translate(w / 2 + title.x * w, h / 2 + title.y * h + shift * 0.08 * h)
  ctx.scale(scale, scale)
  const x = { left: -0.5, center: 0, right: 0.5 }[title.align] * boxWidth * w
  lines.forEach((line, i) => ctx.fillText(line, x, (i - (lines.length - 1) / 2) * lineHeight * size))
  ctx.restore()
}
