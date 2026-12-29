import { AudioSampleSink, type InputAudioTrack } from 'mediabunny'
import { US, type SourceSpan } from '../timeline'

import { RATE } from './rate'
import { stretch } from './stretch'
export const block = 2048
export const sampleAt = (us: number) => Math.round((us * RATE) / US)
export function stereo(data: Float32Array[], index: number) {
  const left = data[0]!,
    right = data[1] ?? left
  const i = Math.max(0, Math.floor(index)),
    j = Math.min(i + 1, left.length - 1),
    fraction = Math.max(0, index - i)
  return [
    left[i]! * (1 - fraction) + left[j]! * fraction,
    right[i]! * (1 - fraction) + right[j]! * fraction,
  ] as const
}
// Round absolute boundaries once so adjacent edits neither lose nor repeat audio samples.
// Yields contiguous interleaved stereo covering exactly the span's sample range.
export function spanAudio(span: SourceSpan, track: InputAudioTrack | null) {
  const start = sampleAt(span.from),
    end = sampleAt(span.to)
  const { speed } = span.clip
  if (speed === 1) return sourceAudio(span, track, start, end)
  const length = end - start
  return stretch(sourceAudio(span, track, 0, Math.ceil(length * speed)), speed, length)
}
/** Yields the source from the start of the span at normal speed, as the samples from start to end. */
async function* sourceAudio(span: SourceSpan, track: InputAudioTrack | null, start: number, end: number) {
  const source = (span.asset.firstUs + span.sourceIn) / US
  let cursor = start
  function packet(samples: Float32Array) {
    cursor += samples.length / 2
    return samples
  }
  function* silence(until: number) {
    while (cursor < until) yield packet(new Float32Array(2 * Math.min(block, until - cursor)))
  }
  if (track) {
    const sink = new AudioSampleSink(track)
    // Include the packet containing the edit's in point, even for non-aligned cuts.
    for await (const sample of sink.samples(source - 0.25, source + (end - start) / RATE)) {
      try {
        const offset = (sample.timestamp - source) * RATE + start
        const stop = Math.min(end, Math.round(offset + sample.duration * RATE))
        if (stop <= cursor) continue
        yield* silence(Math.min(end, Math.round(offset)))
        const channels = Array.from({ length: sample.numberOfChannels }, (_, planeIndex) => {
          const data = new Float32Array(sample.numberOfFrames)
          sample.copyTo(data, { planeIndex, format: 'f32-planar' })
          return data
        })
        while (cursor < stop) {
          const count = Math.min(block, stop - cursor),
            target = new Float32Array(count * 2)
          for (let i = 0; i < count; i++) {
            const index = Math.min(
              sample.numberOfFrames - 1,
              ((cursor + i - offset) * sample.sampleRate) / RATE,
            )
            const [l, r] = stereo(channels, index)
            target[2 * i] = l
            target[2 * i + 1] = r
          }
          yield packet(target)
        }
        if (cursor >= end) break
      } finally {
        sample.close()
      }
    }
  }
  yield* silence(end)
}

export type Part = {
  start: number
  end: number
  gain: number
  /** Extra level at a sample offset from the start of the part, used for fades. */
  envelope?: (offset: number) => number
  open: () => AsyncGenerator<Float32Array>
}
type Voice = Part & { stream: AsyncGenerator<Float32Array>; rest: Float32Array; at: number }
/**
 * Sums parts into fixed blocks on the absolute 48 kHz sample grid from 0 to total. Gaps are silent and
 * the sum is limited at full scale. A part opens when its range is reached and closes at its end.
 */
export async function* mix(parts: readonly Part[], total: number) {
  const waiting = [...parts].sort((a, b) => a.start - b.start)
  let voices: Voice[] = []
  try {
    for (let from = 0; from < total; from += block) {
      const to = Math.min(total, from + block),
        out = new Float32Array(2 * (to - from))
      while (waiting.length && waiting[0]!.start < to) {
        const part = waiting.shift()!
        voices.push({ ...part, stream: part.open(), rest: new Float32Array(0), at: part.start })
      }
      for (const voice of voices) {
        const stop = Math.min(to, voice.end)
        while (voice.at < stop) {
          if (!voice.rest.length) {
            const next = await voice.stream.next()
            if (next.done) throw Error('Audio ended before its clip.')
            voice.rest = next.value
          }
          const count = Math.min(voice.rest.length / 2, stop - voice.at),
            offset = 2 * (voice.at - from)
          for (let i = 0; i < count; i++) {
            const level = voice.gain * (voice.envelope?.(voice.at + i - voice.start) ?? 1)
            out[offset + 2 * i]! += voice.rest[2 * i]! * level
            out[offset + 2 * i + 1]! += voice.rest[2 * i + 1]! * level
          }
          voice.rest = voice.rest.subarray(2 * count)
          voice.at += count
        }
        if (voice.at >= voice.end) await voice.stream.return(undefined)
      }
      voices = voices.filter((v) => v.at < v.end)
      for (let i = 0; i < out.length; i++) out[i] = Math.max(-1, Math.min(1, out[i]!))
      yield { start: from, samples: out }
    }
  } finally {
    for (const voice of voices) await voice.stream.return(undefined)
  }
}
