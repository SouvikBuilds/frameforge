import { RATE } from './rate'

/**
 * Filters that make a voice clearer: less rumble and boom, more of the range that carries consonants. The
 * preview uses the filters of the browser. Export computes the same ones from their published formulas.
 */
export const voiceFilters = [
  { type: 'highpass', frequency: 90, Q: 0, gain: 0 },
  { type: 'lowshelf', frequency: 220, Q: 0, gain: -3 },
  { type: 'peaking', frequency: 3200, Q: 0.9, gain: 5 },
  { type: 'highshelf', frequency: 9000, Q: 0, gain: 2 },
] as const
type Filter = (typeof voiceFilters)[number]
function coefficients({ type, frequency, Q, gain }: Filter, rate: number) {
  const w = (2 * Math.PI * frequency) / rate,
    cos = Math.cos(w),
    sin = Math.sin(w),
    A = 10 ** (gain / 40)
  if (type === 'highpass') {
    const alpha = sin / (2 * 10 ** (Q / 20))
    return [(1 + cos) / 2, -(1 + cos), (1 + cos) / 2, 1 + alpha, -2 * cos, 1 - alpha]
  }
  if (type === 'peaking') {
    const alpha = sin / (2 * Q)
    return [1 + alpha * A, -2 * cos, 1 - alpha * A, 1 + alpha / A, -2 * cos, 1 - alpha / A]
  }
  const slope = 2 * ((sin / 2) * Math.SQRT2) * Math.sqrt(A),
    // The two shelves are mirror images.
    c = type === 'lowshelf' ? cos : -cos,
    s = type === 'lowshelf' ? 1 : -1
  return [
    A * (A + 1 - (A - 1) * c + slope),
    s * 2 * A * (A - 1 - (A + 1) * c),
    A * (A + 1 - (A - 1) * c - slope),
    A + 1 + (A - 1) * c + slope,
    s * -2 * (A - 1 + (A + 1) * c),
    A + 1 + (A - 1) * c - slope,
  ]
}
/** Applies the filters to interleaved stereo sound. */
export async function* clearVoice(source: AsyncGenerator<Float32Array>, rate = RATE) {
  const stages = voiceFilters.map((filter) => {
    const [b0, b1, b2, a0, a1, a2] = coefficients(filter, rate) as [
      number,
      number,
      number,
      number,
      number,
      number,
    ]
    return { b0: b0 / a0, b1: b1 / a0, b2: b2 / a0, a1: a1 / a0, a2: a2 / a0, held: [0, 0, 0, 0] }
  })
  try {
    for await (const samples of source) {
      const out = samples.slice()
      for (const { b0, b1, b2, a1, a2, held } of stages)
        for (let i = 0; i < out.length; i++) {
          const side = 2 * (i % 2),
            x = out[i]!
          const y = b0 * x + held[side]!
          held[side] = b1 * x - a1 * y + held[side + 1]!
          held[side + 1] = b2 * x - a2 * y
          out[i] = y
        }
      yield out
    }
  } finally {
    await source.return(undefined)
  }
}
