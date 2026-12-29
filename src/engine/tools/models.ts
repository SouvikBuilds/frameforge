import { env } from '@huggingface/transformers'
import { runtime } from '../speech/models'
import { readModelFile, writeModelFile } from '../speech/store'
import type { Report } from './job'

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
/** Makes the model program ready and routes every model file through the local store. */
export async function prepareModels(megabytes: number, report: Report) {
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
}
