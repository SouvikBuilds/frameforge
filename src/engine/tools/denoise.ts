const size = 1024
const hop = 256
const half = size / 2
/** Never quieter than this, because complete silence between words sounds unnatural. */
const floor = 0.08
const window = Float32Array.from({ length: size }, (_, i) => Math.sin((Math.PI * (i + 0.5)) / size))
const cos = Float32Array.from({ length: half }, (_, i) => Math.cos((2 * Math.PI * i) / size)),
  sin = Float32Array.from({ length: half }, (_, i) => Math.sin((2 * Math.PI * i) / size))
/** Fourier transform in place. The inverse is not scaled. */
function transform(re: Float32Array, im: Float32Array, inverse: boolean) {
  for (let i = 1, j = 0; i < size; i++) {
    let bit = size >> 1
    for (; j & bit; bit >>= 1) j ^= bit
    j ^= bit
    if (i < j) {
      ;[re[i], re[j]] = [re[j]!, re[i]!]
      ;[im[i], im[j]] = [im[j]!, im[i]!]
    }
  }
  for (let length = 2; length <= size; length *= 2) {
    const step = size / length
    for (let start = 0; start < size; start += length)
      for (let k = 0; k < length / 2; k++) {
        const wr = cos[k * step]!,
          wi = inverse ? sin[k * step]! : -sin[k * step]!
        const a = start + k,
          b = a + length / 2
        const xr = re[b]! * wr - im[b]! * wi,
          xi = re[b]! * wi + im[b]! * wr
        re[b] = re[a]! - xr
        im[b] = im[a]! - xi
        re[a] = re[a]! + xr
        im[a] = im[a]! + xi
      }
  }
}
type Sound = AsyncIterable<Float32Array>
/** Calls back with every overlapping window. Left is the real part and right the imaginary part. */
async function* spectra(source: Sound) {
  const held = new Float32Array(2 * size)
  let filled = size - hop
  const re = new Float32Array(size),
    im = new Float32Array(size)
  const analyse = () => {
    for (let i = 0; i < size; i++) {
      re[i] = held[2 * i]! * window[i]!
      im[i] = held[2 * i + 1]! * window[i]!
    }
    transform(re, im, false)
    held.copyWithin(0, 2 * hop)
    filled = size - hop
    return { re, im }
  }
  for await (const part of source)
    for (let at = 0; at < part.length;) {
      const take = Math.min(part.length - at, 2 * (size - filled))
      held.set(part.subarray(at, at + take), 2 * filled)
      filled += take / 2
      at += take
      if (filled === size) yield analyse()
    }
  // Silence behind the end brings out the last samples.
  for (let i = 0; i < size / hop; i++) {
    held.fill(0, 2 * filled)
    yield analyse()
  }
}
const powerAt = (re: Float32Array, im: Float32Array, k: number) => {
  const mirror = (size - k) % size
  return (re[k]! ** 2 + im[k]! ** 2 + re[mirror]! ** 2 + im[mirror]! ** 2) / 2
}
const levels = 200
/** Usual power of the steady noise at every frequency, from the quietest moments of the sound. */
export async function noiseOf(source: Sound) {
  const counts = new Uint32Array((half + 1) * levels),
    smooth = new Float32Array(half + 1)
  let seen = 0
  for await (const { re, im } of spectra(source)) {
    let total = 0
    for (let k = 0; k <= half; k++) {
      const power = powerAt(re, im, k)
      total += power
      smooth[k] = seen ? 0.85 * smooth[k]! + 0.15 * power : power
    }
    // Digital silence says nothing about the noise.
    if (total < 1e-6) continue
    // The average needs a moment to settle.
    if (++seen < 12) continue
    for (let k = 0; k <= half; k++) {
      const level = Math.round(10 * Math.log10(smooth[k]! + 1e-12)) + 120
      counts[k * levels + Math.max(0, Math.min(levels - 1, level))]!++
    }
  }
  const noise = new Float32Array(half + 1)
  const wanted = Math.max(1, (seen - 11) * 0.1)
  for (let k = 0; k <= half; k++) {
    let level = 0
    for (let count = 0; level < levels - 1; level++) {
      count += counts[k * levels + level]!
      if (count >= wanted) break
    }
    // The quietest tenth lies a little below the average.
    noise[k] = seen < 12 ? 0 : 1.4 * 10 ** ((level - 120) / 10)
  }
  return noise
}
/** Turns down every frequency while it holds little more than the noise. Keeps the exact length. */
export async function* denoise(source: Sound, noise: Float32Array, length: number) {
  const past = new Float32Array(half + 1),
    gains = new Float32Array(half + 1)
  const sum = new Float32Array(2 * size)
  // The first windows begin before the sound does.
  let skip = size - hop,
    left = length
  for await (const { re, im } of spectra(source)) {
    if (left <= 0) return
    for (let k = 0; k <= half; k++) {
      const ratio = powerAt(re, im, k) / (noise[k]! + 1e-12)
      // Mostly the moment before, which avoids chirping.
      const clean = 0.96 * past[k]! + 0.04 * Math.max(0, ratio - 1)
      const gain = Math.max(floor, clean / (1 + clean))
      past[k] = gain * gain * ratio
      gains[k] = gain
    }
    for (let k = 0; k < size; k++) {
      const gain = gains[k <= half ? k : size - k]!
      re[k]! *= gain
      im[k]! *= gain
    }
    transform(re, im, true)
    for (let i = 0; i < size; i++) {
      // Four windows overlap everywhere and add up to two.
      sum[2 * i]! += (re[i]! * window[i]!) / (2 * size)
      sum[2 * i + 1]! += (im[i]! * window[i]!) / (2 * size)
    }
    const out = sum.slice(0, 2 * hop)
    sum.copyWithin(0, 2 * hop)
    sum.fill(0, 2 * (size - hop))
    if (skip > 0) {
      skip -= hop
      continue
    }
    yield out.subarray(0, 2 * Math.min(hop, left))
    left -= hop
  }
}
