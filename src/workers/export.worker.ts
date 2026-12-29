import { encode } from '../engine/export/encode'
import { addFaces } from '../engine/renderer/faces'
import type { Job, WorkerResult } from '../engine/export/options'

const send = (result: WorkerResult) =>
  self.postMessage(result, {
    transfer: 'file' in result && result.file instanceof ArrayBuffer ? [result.file] : [],
  })
self.onmessage = async ({ data }: MessageEvent<Job>) => {
  try {
    // The page types do not cover the font set of a worker.
    if (data.fonts.length) await addFaces((self as unknown as { fonts: FontFaceSet }).fonts, data.fonts)
    send({ file: await encode(data, (progress) => send({ progress })) })
  } catch (error) {
    send({ error: error instanceof Error ? error.message : String(error) })
  }
}
