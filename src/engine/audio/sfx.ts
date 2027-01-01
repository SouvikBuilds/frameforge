import { sounds, soundRate as rate, type SoundId } from '../../config/sounds'

/** Short, deterministic, non-musical sounds. A project can regenerate the same WAV offline. */
const wave = (cycles: number) => Math.sin(2 * Math.PI * cycles)
const decay = (t: number, speed: number) => (t < 0 ? 0 : Math.exp(-speed * t))

export function soundFile(id: SoundId) {
  const { name, seconds } = sounds[id]
  const count = Math.round(rate * seconds)
  const bytes = new ArrayBuffer(44 + count * 2)
  const data = new DataView(bytes)
  const word = (offset: number, value: number) => data.setUint16(offset, value, true)
  const long = (offset: number, value: number) => data.setUint32(offset, value, true)
  const tag = (offset: number, value: string) =>
    new Uint8Array(bytes, offset, value.length).set(new TextEncoder().encode(value))
  tag(0, 'RIFF')
  long(4, bytes.byteLength - 8)
  tag(8, 'WAVEfmt ')
  long(16, 16)
  word(20, 1)
  word(22, 1)
  long(24, rate)
  long(28, rate * 2)
  word(32, 2)
  word(34, 16)
  tag(36, 'data')
  long(40, count * 2)
  let seed = 4903,
    low = 0,
    mid = 0,
    held = 0
  for (let i = 0; i < count; i++) {
    const t = i / rate,
      u = i / (count - 1)
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    const noise = seed / 2147483648 - 1
    low += 0.025 * (noise - low)
    mid += (0.05 + 0.4 * u * u) * (noise - mid)
    let sample = 0
    switch (id) {
      case 'whoosh':
        sample = (4 * low + 0.42 * mid) * Math.exp(-42 * (u - 0.55) ** 2)
        break
      case 'sweep':
        sample = (mid - low) * u ** 2 * Math.min(1, 12 * (1 - u))
        break
      case 'impact':
        sample = wave(46 * t + 5 * (1 - decay(t, 30))) * 0.62 * decay(t, 6) + mid * decay(t, 14)
        break
      case 'pop':
        sample = wave(295 * t + 2800 * t * t) * 0.52 * decay(t, 23)
        break
      case 'click':
        sample = (noise + 0.36 * wave(1710 * t)) * (decay(t, 230) + 0.45 * decay(t - 0.025, 130))
        break
      case 'shutter':
        sample =
          (noise * 0.6 + 0.5 * wave(343 * t)) *
            (decay(t, 65) + decay(t - 0.04, 90) + 0.7 * decay(t - 0.145, 54)) +
          mid * decay(t, 7)
        break
      case 'tape':
        sample = (0.3 * wave(196 * t * (1 - u / 2)) + 1.2 * mid) * (1 - u) ** 1.2
        break
      case 'glitch':
        if (i % (13 + Math.floor(u * 10) * 4) === 0) held = noise
        sample = held * 0.35 * (Math.floor(u * 17) % 3 === 1 ? 0 : 1) * (1 - u)
        break
    }
    const envelope = Math.min(1, i / 48, (count - 1 - i) / 240)
    data.setInt16(44 + i * 2, Math.round(24000 * envelope * Math.tanh(sample)), true)
  }
  return new File([bytes], 'FrameForge · ' + name + '.wav', { type: 'audio/wav', lastModified: 0 })
}

/** An audition never enters the project or the export mix. */
export function audition(source: SoundId | File, done: (failed: boolean) => void) {
  const url = URL.createObjectURL(typeof source === 'string' ? soundFile(source) : source)
  const audio = new Audio(url)
  let active = true
  function stop() {
    if (!active) return
    active = false
    audio.onended = audio.onerror = null
    audio.pause()
    audio.removeAttribute('src')
    audio.load()
    URL.revokeObjectURL(url)
  }
  function finish(failed: boolean) {
    if (!active) return
    stop()
    done(failed)
  }
  audio.onended = () => finish(false)
  audio.onerror = () => finish(true)
  void audio.play().catch(() => finish(true))
  return stop
}
