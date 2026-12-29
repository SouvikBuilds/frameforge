import { transcribe, findSpeech } from '../engine/speech/transcribe'
import { makeCopy } from '../engine/tools/copy'
import { follow } from '../engine/tools/follow'
import type { Report, ToolJob, ToolResult } from '../engine/tools/job'

const send = (result: ToolResult) =>
  self.postMessage(result, {
    transfer: 'copy' in result && result.copy instanceof ArrayBuffer ? [result.copy] : [],
  })
const report: Report = (stage, fraction) => send({ stage, fraction })
async function run(job: ToolJob): Promise<ToolResult> {
  switch (job.task) {
    case 'words':
      return { words: await transcribe(job, report) }
    case 'sound':
      return { sound: await findSpeech(job, report) }
    case 'follow':
      return follow(job, report)
    case 'copy':
      return makeCopy(job, report)
  }
}
self.onmessage = async ({ data }: MessageEvent<ToolJob>) => {
  try {
    send(await run(data))
  } catch (error) {
    send({ error: error instanceof Error ? error.message : String(error) })
  }
}
