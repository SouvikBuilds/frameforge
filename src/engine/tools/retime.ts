import type { Velocity, Clip, AudioClip, Asset } from '../../types/project'
/** Speed changes inside one clip, between half and double speed. */
export const curves = {
  up: 'Slow to fast',
  down: 'Fast to slow',
  hero: 'Slow in the middle',
  rush: 'Fast in the middle',
} as const
export type Curve = keyof typeof curves

export type RampCurve = Curve | Velocity
/** Re-edit the source only while the entire rendered range is still selected. */
export function appliedRamp(clip: Clip | AudioClip, asset?: Asset) {
  if (
    asset &&
    asset.id === clip.assetId &&
    'ramp' in asset &&
    clip.inUs === 0 &&
    asset.ramp?.usedUs === clip.outUs
  )
    return asset.ramp
}
export function velocityPreset(curve: Curve | 'flat'): Velocity {
  const points = (values: [number, number][]): Velocity => ({
    interpolation: 'smooth',
    points: values.map(([at, speed]) => ({ at, speed })),
  })
  switch (curve) {
    case 'up':
      return points([
        [0, 0.5],
        [1, 2],
      ])
    case 'down':
      return points([
        [0, 2],
        [1, 0.5],
      ])
    case 'hero':
      return points([
        [0, 2],
        [1 / 6, 2],
        [0.5, 0.5],
        [5 / 6, 2],
        [1, 2],
      ])
    case 'rush':
      return points([
        [0, 0.5],
        [1 / 6, 0.5],
        [0.5, 2],
        [5 / 6, 0.5],
        [1, 0.5],
      ])
    case 'flat':
      return points([
        [0, 1],
        [0.5, 1],
        [1, 1],
      ])
  }
}
/** Smooth ramps interpolate in octaves. Linear ramps interpolate actual speed. */
export function velocityAt({ points, interpolation }: Velocity, u: number) {
  const next = points.findIndex((p) => p.at > u)
  if (next === -1) return points.at(-1)!.speed
  if (!next) return points[0]!.speed
  const a = points[next - 1]!,
    b = points[next]!
  const t = (u - a.at) / (b.at - a.at)
  if (interpolation === 'linear') return a.speed + (b.speed - a.speed) * t
  return a.speed * (b.speed / a.speed) ** (t * t * (3 - 2 * t))
}
const steps = 2000
/** Relates times in the source to times in the result. Both start at zero. */
export function warp(curve: RampCurve, length: number) {
  const velocity = typeof curve === 'string' ? velocityPreset(curve) : curve
  const out = new Float64Array(steps + 1)
  for (let i = 0; i < steps; i++) {
    const speed = velocityAt(velocity, (i + 0.5) / steps)
    out[i + 1] = out[i]! + length / steps / speed
  }
  const total = out[steps]!
  const toOut = (source: number) => {
    const at = Math.max(0, Math.min(steps, (source / length) * steps)),
      i = Math.min(steps - 1, Math.floor(at))
    return out[i]! + (out[i + 1]! - out[i]!) * (at - i)
  }
  const toSource = (time: number) => {
    if (time <= 0) return 0
    if (time >= total) return length
    let lo = 0,
      hi = steps
    while (hi - lo > 1) {
      const m = (lo + hi) >>> 1
      if (out[m]! <= time) lo = m
      else hi = m
    }
    return ((lo + (time - out[lo]!) / (out[hi]! - out[lo]!)) / steps) * length
  }
  return { total, toOut, toSource }
}
type Read = (from: number, count: number) => AsyncGenerator<Float32Array>
/** Plays interleaved stereo sound from its end to its start. Reads one second at a time. */
export async function* backwards(read: Read, length: number, piece = 48000) {
  for (let end = length; end > 0; end -= piece) {
    const from = Math.max(0, end - piece),
      count = end - from,
      out = new Float32Array(2 * count)
    let at = count
    for await (const part of read(from, count))
      for (let i = 0; i < part.length; i += 2) {
        at--
        out[2 * at] = part[i]!
        out[2 * at + 1] = part[i + 1]!
      }
    yield out
  }
}
type Frame<T> = { canvas: T; timestamp: number }
/**
 * Yields the frames between two times from last to first, with their start in the reversed video. Decoders only
 * run forwards, so it reads short pieces from the end and keeps one piece in memory.
 */
export async function* framesBackwards<T>(
  read: (from: number, to: number) => AsyncIterable<Frame<T>>,
  start: number,
  end: number,
  piece: number,
) {
  let after = end
  for (let n = Math.ceil((end - start) / piece - 1e-6) - 1; n >= 0; n--) {
    const from = start + n * piece
    const held: Frame<T>[] = []
    for await (const frame of read(from, Math.min(end, from + piece)))
      // The first frame of a piece can begin in the piece before it, which will bring it again.
      if ((frame.timestamp >= from - 1e-6 || !n) && frame.timestamp < after - 1e-6) held.push(frame)
    for (const { canvas, timestamp } of held.reverse()) {
      // A little early, so rounding never shows the frame before at an exact frame time.
      yield { canvas, at: Math.max(0, end - after - 0.0005) }
      after = timestamp
    }
  }
}
