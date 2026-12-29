import { env, pipeline, type AutomaticSpeechRecognitionPipeline } from '@huggingface/transformers'
import type { Project } from '../../types/project'
import { audioParts } from '../audio/parts'
import { RATE } from '../audio/rate'
import { mix, sampleAt } from '../audio/render'
import { openInput } from '../decoder/input'
import { relayFor } from '../export/relay'
import { compile, US } from '../timeline'
import { languages, runtime, type LanguageId } from './models'
import { pieces, SPEECH_RATE, spread, unstick, type Word } from './pieces'
import { readModelFile, writeModelFile } from './store'

export type SpeechJob = {
  project: Project
  files: Record<string, File>
  reader: MessagePort
  language: LanguageId
}
export type SpeechResult =
  { stage: 'sound' | 'download' | 'listen'; fraction: number } | { words: Word[] } | { error: string }
type Report = (stage: 'sound' | 'download' | 'listen', fraction: number) => void

const step = RATE / SPEECH_RATE
const taps = Float32Array.from({ length: 31 }, (_, i) => {
  // Low-pass at 7.2 kHz, so that higher sounds do not fold into the speech range.
  const n = i - 15,
    cut = 7200 / RATE
  const sinc = n ? Math.sin(2 * Math.PI * cut * n) / (Math.PI * n) : 2 * cut
  return sinc * (0.54 + 0.46 * Math.cos((Math.PI * n) / 15.5))
})
/** The mix of the sequence as mono sound for the speech model. */
export async function speechSound(job: SpeechJob, report: Report) {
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
async function download(url: string, seen: (bytes: number) => void) {
  const stored = await readModelFile(url).catch(() => undefined)
  if (stored) return stored
  const response = await fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer' })
  if (!response.ok || !response.body) throw Error('Download failed with status ' + response.status + '.')
  const parts: Uint8Array<ArrayBuffer>[] = []
  for await (const part of streamOf(response.body)) {
    parts.push(part)
    seen(part.length)
  }
  // Joined by hand. Safari cannot read a worker's own Blob when the editor was opened as a file.
  const whole = new Uint8Array(parts.reduce((n, part) => n + part.length, 0))
  let at = 0
  for (const part of parts) {
    whole.set(part, at)
    at += part.length
  }
  return whole.buffer
}
async function* streamOf(body: ReadableStream<Uint8Array<ArrayBuffer>>) {
  const reader = body.getReader()
  for (let part = await reader.read(); !part.done; part = await reader.read()) yield part.value
}
const hex = (data: ArrayBuffer) =>
  Array.from(new Uint8Array(data), (n) => n.toString(16).padStart(2, '0')).join('')
/** Keeps a file for the next time. Without room for it, subtitles still work and download again later. */
const keep = (url: string, data: ArrayBuffer) => writeModelFile(url, data).catch(() => undefined)
async function load(id: LanguageId, report: Report) {
  const { model, revision, megabytes, dtype, device } = languages[id]
  let bytes = 0
  const seen = (n: number) => {
    bytes += n
    report('download', Math.min(0.99, bytes / (megabytes * 1e6)))
  }
  const program = await download(runtime.url, seen)
  // Page storage and the network are both outside our control.
  if (globalThis.crypto.subtle && hex(await crypto.subtle.digest('SHA-256', program)) !== runtime.sha256)
    throw Error('The speech program does not match the expected version.')
  await keep(runtime.url, program)
  const wasm = env.backends.onnx.wasm!
  wasm.wasmBinary = program
  // The loader is part of this app. Only the checked bytes above come from the network.
  wasm.wasmPaths = undefined
  wasm.numThreads = 1
  env.useWasmCache = false
  env.useBrowserCache = false
  env.useCustomCache = true
  env.customCache = {
    match: async (url: string) => {
      if (!url.startsWith('https://')) return undefined
      const data = await readModelFile(url).catch(() => undefined)
      return data && new Response(data, { headers: { 'content-length': String(data.byteLength) } })
    },
    put: async (url: string, response: Response) => {
      await keep(url, await response.arrayBuffer())
    },
  }
  env.fetch = async (input: string | URL, init?: RequestInit) => {
    const response = await fetch(input, { ...init, credentials: 'omit', referrerPolicy: 'no-referrer' })
    if (!response.ok || !response.body) return response
    const count = new TransformStream<Uint8Array, Uint8Array>({
      transform(part, controller) {
        seen(part.length)
        controller.enqueue(part)
      },
    })
    const { status, headers } = response
    return new Response(response.body.pipeThrough(count), { status, headers })
  }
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
