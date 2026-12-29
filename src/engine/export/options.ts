import { RATE } from '../audio/rate'
import type { FontFile } from '../../config/fonts'
import type { Project } from '../../types/project'
export const formats = [
  { ext: 'mp4', video: 'avc', audio: 'aac', name: 'MP4 · H.264' },
  { ext: 'webm', video: 'vp9', audio: 'opus', name: 'WebM · VP9' },
  { ext: 'webm', video: 'vp8', audio: 'opus', name: 'WebM · VP8' },
] as const
export type Format = (typeof formats)[number]
export type Job = {
  project: Project
  files: Record<string, File>
  /** Reads files through the page where the worker cannot. */
  reader: MessagePort
  fonts: FontFile[]
  format: Format
  bitrate: number
  sound: boolean
  temp: string
}
export type Result = { progress: number } | { error: string } | { file: Blob }
/** The worker returns a short export as bytes and a long one as a stored file. */
export type WorkerResult = Exclude<Result, { file: Blob }> | { file: Blob | ArrayBuffer }
export const audioBitrate = 160000
export async function supported(p: Project, sound: boolean, bitrate: number) {
  if (!('VideoEncoder' in window) || !('OffscreenCanvas' in window) || !('Worker' in window)) return []
  const { canEncodeAudio, canEncodeVideo, Quality } = await import('../decoder/input')
  const { width, height } = p.canvas
  const checks = await Promise.all(
    formats.map(async (format) => {
      try {
        return (
          (await canEncodeVideo(format.video, { width, height, quality: new Quality({ bitrate }) })) &&
          (!sound ||
            (await canEncodeAudio(format.audio, {
              numberOfChannels: 2,
              sampleRate: RATE,
              quality: new Quality({ bitrate: audioBitrate }),
            })))
        )
      } catch {
        return false
      }
    }),
  )
  return formats.filter((_, i) => checks[i])
}
