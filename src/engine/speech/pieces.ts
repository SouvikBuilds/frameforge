/** Speech recognition works on mono sound at this rate. */
export const SPEECH_RATE = 16000
const frame = SPEECH_RATE / 50
/** Loudness of every 20 ms. */
export function loudness(sound: Float32Array) {
  const out = new Float32Array(Math.ceil(sound.length / frame))
  for (let i = 0; i < out.length; i++) {
    const part = sound.subarray(i * frame, (i + 1) * frame)
    let sum = 0
    for (const v of part) sum += v * v
    out[i] = Math.sqrt(sum / part.length)
  }
  return out
}
const nearby = 250
/**
 * Marks the frames with a voice. Each second is judged against the five seconds around it, so a quiet
 * speaker is still heard when somebody else in the video is loud.
 */
function voice(levels: Float32Array) {
  const loud = new Uint8Array(levels.length)
  for (let from = 0; from < levels.length; from += 50) {
    const around = levels.slice(Math.max(0, from - nearby), from + 50 + nearby).toSorted()
    const floor = around[Math.floor(around.length * 0.1)]!,
      peak = around[Math.floor(around.length * 0.95)]!
    let limit = Math.max(0.0001, Math.min(floor * 3, peak * 0.25), peak * 0.06)
    // Steady sound is background noise when it is quiet. When it is loud there may be a voice in it.
    if (peak < floor * 2.5) limit = peak < 0.01 ? Infinity : 0
    for (let i = from; i < Math.min(levels.length, from + 50); i++) loud[i] = Number(levels[i]! > limit)
  }
  return loud
}
export type Piece = { start: number; end: number; voiced: Uint8Array }
/**
 * Cuts sound at pauses into pieces of at most the given length, in samples. Silence is left out, because
 * the models invent words for it. A long passage without a pause is cut at its quietest moment.
 */
export function pieces(sound: Float32Array, maxSeconds: number, pauseSeconds: number): Piece[] {
  const levels = loudness(sound)
  const loud = voice(levels)
  // Listen again to each gap on its own, for a quiet speaker right before or after a loud one.
  for (let from = 0; from < loud.length; from++) {
    if (loud[from]) continue
    let to = from
    while (to < loud.length && !loud[to]) to++
    if (to - from >= 50) loud.set(voice(levels.slice(from, to)), from)
    from = to
  }
  const pause = Math.round(pauseSeconds * 50),
    most = Math.round(maxSeconds * 50),
    edge = 8
  const runs: { from: number; to: number }[] = []
  loud.forEach((on, i) => {
    if (!on) return
    const last = runs.at(-1)
    if (last && i - last.to < pause) last.to = i + 1
    else runs.push({ from: i, to: i + 1 })
  })
  const split = runs.flatMap(({ from, to }) => {
    const parts = []
    while (to - from > most) {
      let cut = from + Math.floor(most / 2)
      for (let i = cut; i < from + most; i++) if (levels[i]! < levels[cut]!) cut = i
      parts.push({ from, to: cut })
      from = cut
    }
    return [...parts, { from, to }]
  })
  return (
    split
      // A click or a breath is not speech.
      .filter(({ from, to }) => loud.subarray(from, to).reduce((n, v) => n + v, 0) >= 6)
      .map(({ from, to }, i, all) => {
        const start = Math.max(all[i - 1]?.to ?? 0, from - edge),
          end = Math.min(all[i + 1]?.from ?? levels.length, to + edge)
        return {
          start: start * frame,
          end: Math.min(sound.length, end * frame),
          voiced: loud.slice(start, end),
        }
      })
  )
}
export type Word = { text: string; startUs: number; endUs: number }
const toUs = (samples: number) => Math.round((samples / SPEECH_RATE) * 1e6)
/** Spreads the words of a piece over its voiced time by their length, for models that report no times. */
export function spread(text: string, { start, voiced }: Piece): Word[] {
  const words = text.split(/\s+/).filter(Boolean)
  const total = words.reduce((n, w) => n + w.length + 1, 0)
  const times: number[] = []
  voiced.forEach((on, i) => on && times.push(i))
  const at = (part: number, last: boolean) => {
    const place = Math.min(times.length - 1, Math.max(0, Math.round(part * times.length) - Number(last)))
    return toUs(start + (times[place]! + Number(last)) * frame)
  }
  let before = 0
  return words.map((word) => {
    const from = before / total
    before += word.length + 1
    return { text: word, startUs: at(from, false), endUs: at(before / total, true) }
  })
}
/** Models can get stuck on one word. Four or more in a row become one. */
export function unstick(words: Word[]) {
  const out: Word[] = []
  for (let i = 0; i < words.length;) {
    let end = i + 1
    while (words[end]?.text === words[i]!.text) end++
    if (end - i > 3) out.push({ ...words[i]!, endUs: words[end - 1]!.endUs })
    else out.push(...words.slice(i, end))
    i = end
  }
  return out
}
