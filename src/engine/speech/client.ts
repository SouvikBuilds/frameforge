import SpeechWorker from '../../workers/speech.worker.ts?worker'
import type { Project } from '../../types/project'
import { serveFiles } from '../export/relay'
import { media } from '../media/library'
import { compile } from '../timeline'
import type { LanguageId } from './models'
import type { SpeechJob, SpeechResult } from './transcribe'

export const longestMinutes = 60
/** Only the chosen track is heard, or everything that is audible. */
function soundOnly(project: Project, trackId: string): Project {
  if (!trackId) return project
  const tracks = project.sequence.tracks.map((t) =>
    t.type === 'title' ? t : { ...t, solo: t.id === trackId, muted: t.id === trackId ? false : t.muted },
  )
  return { ...project, sequence: { ...project.sequence, tracks } }
}
/** Starts recognition in a worker and returns a function that stops it. */
export function recognizeSpeech(
  source: Project,
  trackId: string,
  language: LanguageId,
  update: (result: SpeechResult) => void,
) {
  const project = soundOnly(source, trackId)
  const timeline = compile(project)
  if (timeline.total > longestMinutes * 60e6)
    throw Error('Subtitles work on sequences of up to ' + longestMinutes + ' minutes.')
  const files: SpeechJob['files'] = {}
  for (const lane of timeline.sources)
    if (lane.audible)
      for (const { asset } of lane.spans) {
        if (!asset.audio) continue
        const entry = media(asset)
        if (!entry) throw Error('Relink ' + asset.name + ' first.')
        files[asset.id] = entry.file
      }
  if (!Object.keys(files).length) throw Error('There is no sound to listen to.')
  const worker = new SpeechWorker()
  const ports = serveFiles(files)
  const stop = () => {
    worker.terminate()
    ports.page.close()
  }
  worker.onmessage = ({ data }: MessageEvent<SpeechResult>) => {
    if (!('stage' in data)) stop()
    update(data)
  }
  worker.onerror = (event) => {
    stop()
    update({ error: event.message || 'Speech recognition stopped unexpectedly.' })
  }
  worker.postMessage({ project, files, language, reader: ports.worker } satisfies SpeechJob, [ports.worker])
  return stop
}
