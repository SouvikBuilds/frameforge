/** Brightness of a small picture. */
export type Grey = { width: number; height: number; data: Float32Array }
export function greyOf(ctx: OffscreenCanvasRenderingContext2D): Grey {
  const { width, height } = ctx.canvas
  const { data } = ctx.getImageData(0, 0, width, height)
  const out = new Float32Array(width * height)
  for (let i = 0; i < out.length; i++)
    out[i] = 0.2126 * data[4 * i]! + 0.7152 * data[4 * i + 1]! + 0.0722 * data[4 * i + 2]!
  return { width, height, data: out }
}
export type Patch = { size: number; data: Float32Array; energy: number }
/** A square of the picture around a centre with its average brightness removed. */
export function patchAt(grey: Grey, cx: number, cy: number, radius: number): Patch | null {
  const size = 2 * radius + 1
  if (cx < radius || cy < radius || cx + radius >= grey.width || cy + radius >= grey.height) return null
  const data = new Float32Array(size * size)
  let sum = 0
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const v = grey.data[(cy - radius + y) * grey.width + cx - radius + x]!
      data[y * size + x] = v
      sum += v
    }
  const mean = sum / data.length
  let energy = 0
  for (let i = 0; i < data.length; i++) {
    data[i]! -= mean
    energy += data[i]! ** 2
  }
  return { size, data, energy }
}
/** How well a square shows movement in its worst direction. Stripes and flat areas score near zero. */
function grip(grey: Grey, cx: number, cy: number, radius: number) {
  if (cx <= radius || cy <= radius || cx + radius + 1 >= grey.width || cy + radius + 1 >= grey.height)
    return 0
  const { data, width } = grey
  let xx = 0,
    yy = 0,
    xy = 0
  for (let y = cy - radius; y <= cy + radius; y++)
    for (let x = cx - radius; x <= cx + radius; x++) {
      const i = y * width + x
      const gx = (data[i + 1]! - data[i - 1]!) / 2,
        gy = (data[i + width]! - data[i - width]!) / 2
      xx += gx * gx
      yy += gy * gy
      xy += gx * gy
    }
  const half = (xx + yy) / 2
  return (half - Math.hypot((xx - yy) / 2, xy)) / (2 * radius + 1) ** 2
}
/** The spot near a click that is easiest to follow, or null when there is only a flat area or an edge. */
export function anchor(grey: Grey, x: number, y: number, radius: number) {
  const reach = 10
  const [x0, y0] = [Math.round(x), Math.round(y)]
  let best: { x: number; y: number } | null = null,
    most = 0
  for (let dy = -reach; dy <= reach; dy += 2)
    for (let dx = -reach; dx <= reach; dx += 2) {
      const far = Math.hypot(dx, dy) / reach
      if (far > 1) continue
      const value = grip(grey, x0 + dx, y0 + dy, radius)
      // The clicked spot wins unless another one is clearly better.
      if (value > 2 && value * (1 - 0.7 * far) > most) {
        most = value * (1 - 0.7 * far)
        best = { x: x0 + dx, y: y0 + dy }
      }
    }
  return best
}
/** Likeness from -1 to 1, whatever the brightness and contrast. */
function likeness(grey: Grey, patch: Patch, cx: number, cy: number) {
  const { size, data } = patch,
    radius = (size - 1) / 2
  let sum = 0,
    squares = 0,
    product = 0
  for (let y = 0; y < size; y++) {
    const row = (cy - radius + y) * grey.width + cx - radius
    for (let x = 0; x < size; x++) {
      const v = grey.data[row + x]!
      sum += v
      squares += v * v
      product += v * data[y * size + x]!
    }
  }
  const energy = squares - (sum * sum) / data.length
  return product / Math.sqrt(Math.max(1, energy) * Math.max(1, patch.energy))
}
/** The place near a position that looks most like the patch, to a fraction of a pixel. */
export function find(grey: Grey, patch: Patch, x: number, y: number, reach: number) {
  const radius = (patch.size - 1) / 2
  const inside = (cx: number, cy: number) =>
    cx >= radius && cy >= radius && cx + radius < grey.width && cy + radius < grey.height
  const [x0, y0] = [Math.round(x), Math.round(y)]
  let best = { x: x0, y: y0, score: -1 },
    rank = -Infinity
  const test = (cx: number, cy: number) => {
    if (!inside(cx, cy)) return
    const score = likeness(grey, patch, cx, cy)
    // Stripes look the same all along their length, so the nearest of similar places wins.
    const value = score - 0.1 * (((cx - x) ** 2 + (cy - y) ** 2) / reach ** 2)
    if (value > rank) {
      rank = value
      best = { x: cx, y: cy, score }
    }
  }
  // Every position counts. Fine detail looks different one pixel away.
  for (let dy = -reach; dy <= reach; dy++) for (let dx = -reach; dx <= reach; dx++) test(x0 + dx, y0 + dy)
  // The top of a parabola through the neighbours.
  const peak = (a: number, b: number, c: number) => {
    const bend = a - 2 * b + c
    return bend < 0 ? Math.max(-0.5, Math.min(0.5, (0.5 * (a - c)) / bend)) : 0
  }
  const { x: bx, y: by, score } = best
  if (!inside(bx - 1, by - 1) || !inside(bx + 1, by + 1)) return best
  const at = (dx: number, dy: number) => likeness(grey, patch, bx + dx, by + dy)
  return {
    x: bx + peak(at(-1, 0), score, at(1, 0)),
    y: by + peak(at(0, -1), score, at(0, 1)),
    score,
  }
}
