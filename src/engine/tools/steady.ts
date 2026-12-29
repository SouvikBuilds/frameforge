import type { WrappedCanvas } from 'mediabunny'
import type { Change } from './copy'
import { find, greyOf, patchAt, type Grey } from './match'

/** Movement between two pictures: a shift, a turn and a zoom around the centre. */
export type Shift = { x: number; y: number; turn: number; zoom: number }
type Pair = { x: number; y: number; dx: number; dy: number }
/** The shift that fits most pairs. Points that move by themselves are left out step by step. */
export function fitShift(pairs: Pair[]): Shift {
  let used = pairs
  let shift: Shift = { x: 0, y: 0, turn: 0, zoom: 0 }
  const median = (list: number[]) => list.toSorted((a, b) => a - b)[Math.floor(list.length / 2)] ?? 0
  const start = { x: median(pairs.map((p) => p.dx)), y: median(pairs.map((p) => p.dy)) }
  used = pairs.filter((p) => Math.hypot(p.dx - start.x, p.dy - start.y) < 6)
  for (let round = 0; round < 4 && used.length >= 3; round++) {
    const n = used.length
    const mean = (key: keyof Pair) => used.reduce((sum, p) => sum + p[key], 0) / n
    const [mx, my, mdx, mdy] = [mean('x'), mean('y'), mean('dx'), mean('dy')]
    let spread = 1e-6,
      along = 0,
      across = 0
    for (const p of used) {
      const [x, y, dx, dy] = [p.x - mx, p.y - my, p.dx - mdx, p.dy - mdy]
      spread += x * x + y * y
      along += x * dx + y * dy
      across += x * dy - y * dx
    }
    const zoom = along / spread,
      turn = across / spread
    shift = { zoom, turn, x: mdx - zoom * mx + turn * my, y: mdy - zoom * my - turn * mx }
    const error = (p: Pair) =>
      Math.hypot(
        shift.x + shift.zoom * p.x - shift.turn * p.y - p.dx,
        shift.y + shift.zoom * p.y + shift.turn * p.x - p.dy,
      )
    const limit = Math.max(0.35, 2.5 * median(used.map(error)))
    const next = pairs.filter((p) => error(p) < limit)
    if (next.length < Math.max(3, pairs.length * 0.25)) break
    used = next
  }
  return used.length >= 3 ? shift : { x: start.x, y: start.y, turn: 0, zoom: 0 }
}
/** Replaces a shaky path by a smooth one and returns what must be added to each frame. */
export function corrections(path: readonly number[], radius: number, limit: number) {
  return path.map((value, i) => {
    let sum = 0,
      weights = 0
    // At the ends the window shrinks on both sides, so a steady pan is not pulled back.
    const reach = Math.min(2 * radius, i, path.length - 1 - i)
    for (let k = -reach; k <= reach; k++) {
      const weight = Math.exp(-0.5 * (k / radius) ** 2)
      sum += weight * path[i + k]!
      weights += weight
    }
    return Math.max(-limit, Math.min(limit, sum / weights - value))
  })
}
const wide = 320
const radius = 7
const room = 0.06
/** Measures the shake of all frames, then returns a change that removes it. The picture is enlarged by 12 percent. */
export async function steadier(
  frames: AsyncGenerator<WrappedCanvas>,
  seen: (time: number) => void,
): Promise<Change> {
  const small = new OffscreenCanvas(wide, 2).getContext('2d', { willReadFrequently: true })!
  const path = { x: [0], y: [0], turn: [0], zoom: [0] }
  let before: Grey | null = null
  let count = 0,
    firstTime = 0,
    lastTime = 0
  for await (const { canvas, timestamp } of frames) {
    const height = Math.round((wide * canvas.height) / canvas.width)
    if (small.canvas.height !== height) small.canvas.height = height
    small.drawImage(canvas, 0, 0, wide, height)
    const grey = greyOf(small)
    if (before) {
      const pairs: Pair[] = []
      for (let row = 1; row <= 6; row++)
        for (let column = 1; column <= 9; column++) {
          const x = Math.round((column * wide) / 10),
            y = Math.round((row * height) / 7)
          const patch = patchAt(before, x, y, radius)
          // Flat areas have no movement to see.
          if (!patch || patch.energy / patch.data.length < 30) continue
          const found = find(grey, patch, x, y, 12)
          if (found.score > 0.7)
            pairs.push({ x: x - wide / 2, y: y - height / 2, dx: found.x - x, dy: found.y - y })
        }
      const { x, y, turn, zoom } = fitShift(pairs)
      path.x.push(path.x.at(-1)! + x / wide)
      path.y.push(path.y.at(-1)! + y / wide)
      path.turn.push(path.turn.at(-1)! + turn)
      path.zoom.push(path.zoom.at(-1)! + zoom)
    } else firstTime = timestamp
    before = grey
    lastTime = timestamp
    count++
    seen(timestamp)
  }
  const fps = lastTime > firstTime ? (count - 1) / (lastTime - firstTime) : 30
  const smooth = 0.5 * fps
  const x = corrections(path.x, smooth, room * 0.8),
    y = corrections(path.y, smooth, room * 0.4),
    turn = corrections(path.turn, smooth, 0.012),
    zoom = corrections(path.zoom, smooth, 0.01)
  return (ctx, image, i) => {
    const { width, height } = ctx.canvas
    ctx.save()
    ctx.fillRect(0, 0, width, height)
    ctx.translate(width / 2 + (x[i] ?? 0) * width, height / 2 + (y[i] ?? 0) * width)
    ctx.rotate(turn[i] ?? 0)
    const scale = 1 + 2 * room + (zoom[i] ?? 0)
    ctx.scale(scale, scale)
    ctx.drawImage(image, -width / 2, -height / 2)
    ctx.restore()
  }
}
