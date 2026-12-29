import { pipeline, type AutomaticSpeechRecognitionPipeline } from '@huggingface/transformers'
import { audioParts } from '../audio/parts'
import { RATE } from '../audio/rate'
import { mix, sampleAt } from '../audio/render'
import { openInput } from '../decoder/input'
import { relayFor } from '../export/relay'
import { compile, US } from '../timeline'
import { prepareModels } from '../tools/models'
import type { Report, Sound, ToolJob } from '../tools/job'
import { languages, type LanguageId } from './models'
import { loudness, pieces, SPEECH_RATE, spread, unstick, type Word } from './pieces'

type SpeechJob = Extract<ToolJob, { task: 'words' }>
type SoundJob = Extract<ToolJob, { task: 'words' | 'sound' }>

const step = RATE / SPEECH_RATE
const taps = Float32Array.from({ length: 31 }, (_, i) => {
  // Low-pass at 7.2 kHz, so that higher sounds do not fold into the speech range.
  const n = i - 15,
    cut = 7200 / RATE
  const sinc = n ? Math.sin(2 * Math.PI * cut * n) / (Math.PI * n) : 2 * cut
  return sinc * (0.54 + 0.46 * Math.cos((Math.PI * n) / 15.5))
})
/** The mix of the sequence as mono sound for the speech model. */
export async function speechSound(job: SoundJob, report: Report) {
  const timeline = compile(job.project)
  const total = sampleAt(timeline.total)
  const relay = await relayFor(job.files, job.reader)
  const parts = audioParts(timeline, (id) => openInput(job.files[id]!, relay?.(id)))
  const sound = new Float32Array(Math.floor(total / step))
  for await (const { start, samples } of mix(parts, total)) {
    // Each input sample adds to the outputs its filter reaches, so blocks need no overlap.
    for (let i = 0; i < samples.length / 2; i++) {
      const value = (samples[2 * i]! + samples[2 * i + 1]!) / 2
      if (!value) continue
      const at = start + i
      for (let out = Math.ceil((at - 15) / step); out <= (at + 15) / step; out++)
        if (out >= 0 && out < sound.length) sound[out]! += value * taps[at - out * step + 15]!
    }
    report('sound', start / total)
  }
  return sound
}
async function load(id: LanguageId, report: Report) {
  const { model, revision, megabytes, dtype, device } = languages[id]
  await prepareModels(megabytes, report)
  return pipeline('automatic-speech-recognition', model, { dtype, device, revision })
}
type Output = { text: string; chunks?: { text: string; timestamp: [number, number | null] }[] }
async function listen(
  recognize: AutomaticSpeechRecognitionPipeline,
  sound: Float32Array,
  id: LanguageId,
  report: Report,
) {
  const { language, timed } = languages[id]
  const list = timed ? pieces(sound, 28, 1.2) : pieces(sound, 15, 0.7)
  const words: Word[] = []
  for (const [i, piece] of list.entries()) {
    report('listen', i / list.length)
    const part = sound.slice(piece.start, piece.end)
    const options = { language, task: 'transcribe', ...(timed ? { return_timestamps: 'word' as const } : {}) }
    const { text, chunks } = (await recognize(part, options)) as Output
    if (!timed) {
      words.push(...unstick(spread(text, piece)))
      continue
    }
    const offset = piece.start / SPEECH_RATE,
      end = piece.end / SPEECH_RATE
    const us = (seconds: number) => Math.round(Math.min(end, offset + seconds) * US)
    words.push(
      ...unstick(
        (chunks ?? [])
          .map(({ text, timestamp: [from, to] }) => ({
            text: text.trim(),
            startUs: us(from),
            endUs: Math.max(us(from), us(to ?? from + 0.3)),
          }))
          .filter((w) => w.text),
      ),
    )
  }
  return words
}
export async function transcribe(job: SpeechJob, report: Report) {
  const sound = await speechSound(job, report)
  if (!pieces(sound, 28, 1.2).length) throw Error('No speech was found in the selected sound.')
  report('download', 0)
  const recognize = await load(job.language, report).catch((error: unknown) => {
    throw Error(
      'The speech model could not be loaded. Check your internet connection. ' +
        (error instanceof Error ? error.message : String(error)),
    )
  })
  const words = await listen(recognize, sound, job.language, report)
  if (!words.length) throw Error('No words were recognized in the selected sound.')
  return words
}
/** Finds the passages with a voice. Pauses shorter than the given seconds belong to the passage. */
export async function findSpeech(job: Extract<ToolJob, { task: 'sound' }>, report: Report): Promise<Sound> {
  const sound = await speechSound(job, report)
  const us = (samples: number) => Math.round((samples / SPEECH_RATE) * US)
  const speech = pieces(sound, Infinity, job.pause).map((p) => ({ from: us(p.start), to: us(p.end) }))
  return { speech, loudness: loudness(sound) }
}
