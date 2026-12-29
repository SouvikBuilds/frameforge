import MediaWorker from '../../workers/media.worker.ts?worker'
import type { Project } from '../../types/project'
import { serveFiles } from '../export/relay'
import { media } from '../media/library'
import { compile } from '../timeline'
import type { Task, ToolJob, ToolResult } from './job'

export const longestMinutes = 60
/** Only the chosen track is heard, or everything that is audible. */
export function soundOnly(project: Project, trackId: string): Project {
  if (!trackId) return project
  const tracks = project.sequence.tracks.map((t) =>
    t.type === 'title' ? t : { ...t, solo: t.id === trackId, muted: t.id === trackId ? false : t.muted },
  )
  return { ...project, sequence: { ...project.sequence, tracks } }
}
function filesFor(task: Task, project: Project) {
  const files: ToolJob['files'] = {}
  const add = (id: string) => {
    const asset = project.assets.find((a) => a.id === id)
    const file = asset && media(asset)?.file
    if (!file) throw Error('Relink ' + (asset?.name ?? 'the media') + ' first.')
    files[id] = file
  }
  if (task.task === 'copy') {
    add(task.assetId)
    return files
  }
  const timeline = compile(task.project)
  if (task.task === 'follow') {
    for (const lane of timeline.videos)
      if (lane.visible)
        for (const span of lane.spans) if (span.from < task.to && span.to > task.from) add(span.asset.id)
    if (!Object.keys(files).length) throw Error('There is no video to look at.')
    return files
  }
  if (timeline.total > longestMinutes * 60e6)
    throw Error('This works on sequences of up to ' + longestMinutes + ' minutes.')
  for (const lane of timeline.sources)
    if (lane.audible) for (const { asset } of lane.spans) if (asset.audio) add(asset.id)
  if (!Object.keys(files).length) throw Error('There is no sound to listen to.')
  return files
}
/** Starts a task in a worker and returns a function that stops it. */
export function runTool(task: Task, project: Project, update: (result: ToolResult) => void) {
  const files = filesFor(task, project)
  const worker = new MediaWorker()
  const ports = serveFiles(files)
  const stop = () => {
    worker.terminate()
    ports.page.close()
  }
  worker.onmessage = ({ data }: MessageEvent<ToolResult>) => {
    if (!('stage' in data)) stop()
    update(data)
  }
  worker.onerror = (event) => {
    stop()
    update({ error: event.message || 'The task stopped unexpectedly.' })
  }
  worker.postMessage({ ...task, files, reader: ports.worker } satisfies ToolJob, [ports.worker])
  return stop
}
