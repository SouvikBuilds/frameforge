import ExportWorker from '../../workers/export.worker.ts?worker'
import { media } from '../media/library'
import { uid } from '../../types/project'
import { compile } from '../timeline'
import type { Job, Result } from './options'

export function download(blob: Blob, filename: string) {
  const link = document.createElement('a')
  const url = URL.createObjectURL(blob)
  link.href = url
  link.download = filename.replace(/[/\\:*?"<>|]/g, '-')
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 60000)
}
export function runExport(options: Omit<Job, 'temp' | 'files'>, update: (data: Result) => void) {
  const { project } = options
  const files: Job['files'] = {}
  // A hidden and silent track contributes nothing, so its media may be missing.
  const lanes = compile(project).sources.filter((lane) => lane.visible || lane.audible)
  const used = new Set(lanes.flatMap((lane) => lane.spans.map((s) => s.asset.id)))
  for (const asset of project.assets) {
    if (!used.has(asset.id)) continue
    const entry = media(asset)
    if (!entry) throw Error('Relink ' + asset.name + ' before export.')
    files[asset.id] = entry.file
  }
  const worker = new ExportWorker()
  const temp = 'frameforge-output-' + uid()
  const clear = () =>
    navigator.storage
      ?.getDirectory?.()
      .then((root) => root.removeEntry(temp))
      .catch(() => undefined)
  worker.onmessage = ({ data }: MessageEvent<Result>) => {
    if ('file' in data || 'error' in data) worker.terminate()
    update(data)
  }
  worker.onerror = (event) => {
    worker.terminate()
    update({ error: event.message || 'The export worker stopped unexpectedly.' })
  }
  try {
    worker.postMessage({ ...options, temp, files } satisfies Job)
  } catch (error) {
    worker.terminate()
    throw error
  }
  return (downloaded = false) => {
    worker.terminate()
    if (downloaded) setTimeout(clear, 60000)
    else void clear()
  }
}
