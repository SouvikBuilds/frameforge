import type { GraphicShape, Mask } from '../../types/project'
type Surface = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D

const star = Array.from({ length: 10 }, (_, i) => {
  const radius = i % 2 ? 0.191 : 0.5,
    angle = (i * Math.PI) / 5 - Math.PI / 2
  return [radius * Math.cos(angle), radius * Math.sin(angle)] as const
})
const polygons: Partial<Record<GraphicShape, readonly (readonly [number, number])[]>> = {
  star,
  diamond: [
    [0, -0.5],
    [0.5, 0],
    [0, 0.5],
    [-0.5, 0],
  ],
  triangle: [
    [0, -0.5],
    [0.5, 0.5],
    [-0.5, 0.5],
  ],
}
/** Adds a shape of the given size around a centre to the current path. */
export function trace(ctx: Surface, shape: GraphicShape, x: number, y: number, w: number, h: number) {
  const polygon = polygons[shape]
  if (polygon) {
    polygon.forEach(([px, py], i) => ctx[i ? 'lineTo' : 'moveTo'](x + px * w, y + py * h))
    ctx.closePath()
  } else if (shape === 'ellipse') ctx.ellipse(x, y, w / 2, h / 2, 0, 0, 2 * Math.PI)
  else if (shape === 'heart') {
    const at = (px: number, py: number) => [x + px * w, y + py * h] as const
    ctx.moveTo(...at(0, 0.5))
    ctx.bezierCurveTo(...at(-0.75, -0.02), ...at(-0.45, -0.72), ...at(0, -0.27))
    ctx.bezierCurveTo(...at(0.45, -0.72), ...at(0.75, -0.02), ...at(0, 0.5))
    ctx.closePath()
  } else if (shape === 'arrow') {
    const head = Math.min(w / 2, 1.2 * h),
      right = x + w / 2
    ctx.moveTo(x - w / 2, y - h / 5)
    ctx.lineTo(right - head, y - h / 5)
    ctx.lineTo(right - head, y - h / 2)
    ctx.lineTo(right, y)
    ctx.lineTo(right - head, y + h / 2)
    ctx.lineTo(right - head, y + h / 5)
    ctx.lineTo(x - w / 2, y + h / 5)
    ctx.closePath()
  } else ctx.rect(x - w / 2, y - h / 2, w, h)
}
const surface = () => new OffscreenCanvas(1, 1).getContext('2d')!
let stencil: OffscreenCanvasRenderingContext2D | null = null
let drawn = ''
/** The mask as opaque pixels. It is kept while nothing changes. */
function stencilOf(mask: Mask, width: number, height: number) {
  stencil ??= surface()
  const key = JSON.stringify([mask, width, height])
  if (key === drawn) return stencil.canvas
  drawn = key
  Object.assign(stencil.canvas, { width, height })
  const w = mask.width * width,
    h = mask.height * height
  // A shadow is the one soft edge that every browser can draw. The shape itself is out of view.
  const away = 4 * (width + height)
  stencil.shadowColor = '#000'
  stencil.shadowBlur = mask.feather * 0.5 * Math.min(width, height)
  stencil.shadowOffsetX = away
  stencil.beginPath()
  trace(stencil, mask.shape, mask.x * width - away, mask.y * height, w, h)
  stencil.fill()
  return stencil.canvas
}
let cut: OffscreenCanvasRenderingContext2D | null = null
/** Returns the picture with everything outside its mask transparent. Draw it before the next call. */
export function masked(image: CanvasImageSource, mask: Mask, width: number, height: number) {
  cut ??= surface()
  if (cut.canvas.width !== width || cut.canvas.height !== height) Object.assign(cut.canvas, { width, height })
  cut.globalCompositeOperation = 'copy'
  cut.drawImage(image, 0, 0, width, height)
  cut.globalCompositeOperation = mask.invert ? 'destination-out' : 'destination-in'
  cut.drawImage(stencilOf(mask, width, height), 0, 0)
  return cut.canvas
}
