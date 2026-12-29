const hop = 960
const reach = 480
const coarse = 4
/**
 * Changes the length of interleaved 48 kHz stereo sound without changing its pitch. The sound is cut into
 * 20 ms steps that are crossfaded. Each step starts at the place near its ideal position that best continues
 * the waveform before it. Yields exactly the wanted number of samples and keeps about 60 ms in memory.
 */
export async function* stretch(
  source: AsyncGenerator<Float32Array>,
  /** One speed, or the place in the source for every place in the result. */
  speed: number | ((position: number) => number),
  length: number,
) {
  const sourceOf = typeof speed === 'number' ? (position: number) => position * speed : speed
  let held: Float32Array = new Float32Array(0),
    // Position of the first held sample in the source.
    base = 0,
    ended = false
  async function fill(until: number) {
    const parts = [held]
    let count = held.length / 2
    while (!ended && base + count < until) {
      const next = await source.next()
      if (next.done) ended = true
      else {
        parts.push(next.value)
        count += next.value.length / 2
      }
    }
    if (parts.length === 1) return
    const joined = new Float32Array(2 * count)
    let at = 0
    for (const part of parts) {
      joined.set(part, at)
      at += part.length
    }
    held = joined
  }
  function forget(before: number) {
    const drop = Math.max(0, Math.min(before - base, held.length / 2))
    held = held.slice(2 * drop)
    base += drop
  }
  const value = (position: number, channel: number) => held[2 * (position - base) + channel] ?? 0
  const mono = (position: number) => value(position, 0) + value(position, 1)
  /** How well the sound at a position matches the sound that would follow naturally. */
  function likeness(position: number, natural: Float32Array, step: number) {
    let product = 0,
      energy = 1e-9
    for (let i = 0; i < hop; i += step) {
      const v = mono(position + i)
      product += v * natural[i]!
      energy += v * v
    }
    return product / Math.sqrt(energy)
  }
  function best(around: number, natural: Float32Array) {
    let place = around,
      score = -Infinity
    const search = (from: number, to: number, by: number, step: number) => {
      score = -Infinity
      for (let position = Math.max(base, from); position <= to; position += by) {
        const s = likeness(position, natural, step)
        if (s > score) {
          score = s
          place = position
        }
      }
    }
    search(around - reach, around + reach, coarse, coarse)
    search(place - coarse, place + coarse, 1, 2)
    return place
  }
  const natural = new Float32Array(hop)
  let previous = -hop
  try {
    for (let done = 0; done < length; done += hop) {
      const ideal = Math.round(sourceOf(done)),
        follow = previous + hop
      await fill(Math.max(ideal + reach + coarse, follow) + hop)
      for (let i = 0; i < hop; i++) natural[i] = mono(follow + i)
      const place = done ? best(ideal, natural) : 0
      const out = new Float32Array(2 * Math.min(hop, length - done))
      for (let i = 0; i < out.length / 2; i++) {
        const mix = done ? Math.sin((Math.PI / 2) * ((i + 0.5) / hop)) ** 2 : 1
        for (const channel of [0, 1])
          out[2 * i + channel] = value(follow + i, channel) * (1 - mix) + value(place + i, channel) * mix
      }
      previous = place
      forget(Math.min(place + hop, Math.round(sourceOf(done + hop)) - reach - coarse))
      yield out
    }
  } finally {
    await source.return(undefined)
  }
}
