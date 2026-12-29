/** Speed changes inside one clip, between half and double speed. */
export const curves = {
  up: 'Slow to fast',
  down: 'Fast to slow',
  hero: 'Slow in the middle',
  rush: 'Fast in the middle',
} as const
export type Curve = keyof typeof curves
const smooth = (n: number) => n * n * (3 - 2 * n)
/** Part of the way from slow (0) to fast (1) at a part of the source. */
const shape: Record<Curve, (u: number) => number> = {
  up: smooth,
  down: (u) => 1 - smooth(u),
  hero: (u) => smooth(Math.min(1, Math.abs(2 * u - 1) * 1.5)),
  rush: (u) => 1 - smooth(Math.min(1, Math.abs(2 * u - 1) * 1.5)),
}
const steps = 2000
/** Relates times in the source to times in the result. Both start at zero. */
export function warp(curve: Curve, length: number) {
  const out = new Float64Array(steps + 1)
  for (let i = 0; i < steps; i++) {
    const speed = 0.5 * 4 ** shape[curve]((i + 0.5) / steps)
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
