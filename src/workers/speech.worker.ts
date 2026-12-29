import { transcribe, type SpeechJob, type SpeechResult } from '../engine/speech/transcribe'

const send = (result: SpeechResult) => self.postMessage(result)
self.onmessage = async ({ data }: MessageEvent<SpeechJob>) => {
  try {
    send({ words: await transcribe(data, (stage, fraction) => send({ stage, fraction })) })
  } catch (error) {
    send({ error: error instanceof Error ? error.message : String(error) })
  }
}
