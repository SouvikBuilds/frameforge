import type { openInput } from '../decoder/input'
import { US, type SourceSpan, type Timeline } from '../timeline'
import { levelAt } from './fade'
import { RATE } from './rate'
import { sampleAt, spanAudio, type Part } from './render'
import { clearVoice } from './voice'

export type OpenAsset = (id: string) => ReturnType<typeof openInput>
/** Everything that can be heard, ready for the mixer. */
export function audioParts(timeline: Timeline, open: OpenAsset): Part[] {
  return timeline.sources.flatMap((lane) =>
    !lane.audible || !lane.track.gain
      ? []
      : (lane.spans as SourceSpan[])
          .filter((span) => span.asset.audio)
          .map((span) => ({
            start: sampleAt(span.from),
            end: sampleAt(span.to),
            gain: lane.track.gain,
            envelope: (offset: number) => levelAt(span, span.from + (offset * US) / RATE),
            open: async function* () {
              const input = open(span.asset.id)
              try {
                const sound = spanAudio(span, await input.getPrimaryAudioTrack())
                yield* span.clip.clear ? clearVoice(sound) : sound
              } finally {
                input.dispose()
              }
            },
          })),
  )
}
