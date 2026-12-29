import ExportWorker from '../../workers/export.worker.ts?worker'
import { exportFonts } from '../media/fonts'
import { media } from '../media/library'
import { uid } from '../../types/project'
import { compile } from '../timeline'
import { serveFiles } from './relay'
import type { Job, Result, WorkerResult } from './options'

export function download(blob: Blob, filename: string) {
  const link = document.createElement('a')
  const url = URL.createObjectURL(blob)
  link.href = url
  link.download = filename.replace(/[/\\:*?"<>|]/g, '-')
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 60000)
}
export function runExport(
  options: Omit<Job, 'temp' | 'files' | 'fonts' | 'reader'>,
  update: (data: Result) => void,
) {
  const { project } = options
  const files: Job['files'] = {}
  // A hidden and silent track contributes nothing, so its media may be missing.
  const lanes = compile(project).sources.filter((lane) => lane.visible || lane.audible)
  const used = new Set(lanes.flatMap((lane) => lane.spans.map((s) => s.asset.id)))
  for (const track of project.sequence.tracks) {
    if (track.type === 'audio' || !track.visible) continue
    for (const clip of track.clips) {
      const extra = 'title' in clip ? clip.title.graphic?.assetId : clip.look.lut
      if (extra) used.add(extra)
    }
  }
  for (const asset of project.assets) {
    if (!used.has(asset.id)) continue
    const entry = media(asset)
    if (!entry) throw Error('Relink ' + asset.name + ' before export.')
    files[asset.id] = entry.file
  }
  const fonts = exportFonts(project)
  const worker = new ExportWorker()
  const ports = serveFiles(files)
  const stop = () => {
    worker.terminate()
    ports.page.close()
  }
  const temp = 'frameforge-output-' + uid()
  const clear = () =>
    navigator.storage
      ?.getDirectory?.()
      .then((root) => root.removeEntry(temp))
      .catch(() => undefined)
  worker.onmessage = ({ data }: MessageEvent<WorkerResult>) => {
    if ('file' in data || 'error' in data) stop()
    update('file' in data ? { file: data.file instanceof Blob ? data.file : new Blob([data.file]) } : data)
  }
  worker.onerror = (event) => {
    stop()
    update({ error: event.message || 'The export worker stopped unexpectedly.' })
  }
  try {
    worker.postMessage({ ...options, temp, files, fonts, reader: ports.worker } satisfies Job, [ports.worker])
  } catch (error) {
    stop()
    throw error
  }
  return (downloaded = false) => {
    stop()
    if (downloaded) setTimeout(clear, 60000)
    else void clear()
  }
}
