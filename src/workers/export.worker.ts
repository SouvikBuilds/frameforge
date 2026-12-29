import { encode } from '../engine/export/encode'
import type { Job, Result } from '../engine/export/options'

const send = (result: Result) => self.postMessage(result)
self.onmessage = async ({ data }: MessageEvent<Job>) => {
  try {
    send({ file: await encode(data, (progress) => send({ progress })) })
  } catch (error) {
    send({ error: error instanceof Error ? error.message : String(error) })
  }
}
