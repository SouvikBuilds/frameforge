import { RATE } from '../audio/rate'
import { canEncodeAudio, canEncodeVideo, Quality } from '../decoder/input'
import type { FontFile } from '../../config/fonts'
import type { Project } from '../../types/project'
export const formats = [
  { ext: 'mp4', video: 'avc', audio: 'aac', name: 'MP4 · H.264' },
  { ext: 'webm', video: 'vp9', audio: 'opus', name: 'WebM · VP9' },
  { ext: 'webm', video: 'vp8', audio: 'opus', name: 'WebM · VP8' },
] as const
export type Format = (typeof formats)[number]
type Canvas = Project['canvas']

/** The sequence stays first. Fit other sizes inside a landscape or portrait frame without reframing. */
export function exportSizes(canvas: Canvas) {
  const sizes = [canvas]
  const { width, height } = canvas
  for (const [long, short] of [
    [3840, 2160],
    [1920, 1080],
  ] as const) {
    const scale = Math.min(long / Math.max(width, height), short / Math.min(width, height))
    const even = (n: number) => Math.max(2, Math.round((n * scale) / 2) * 2)
    const w = even(width),
      h = even(height)
    if (w !== width || h !== height) sizes.push({ ...canvas, width: w, height: h })
  }
  return sizes
}

export function resolutionLabel({ width, height }: Canvas) {
  const long = Math.max(width, height),
    short = Math.min(width, height)
  const size = width + ' × ' + height
  if (long === 3840 && short === 2160) return '4K UHD · ' + size
  if (long === 1920 && short === 1080) return 'Full HD · ' + size
  return size
}

export const bitrateMbps = [2, 4, 6, 10, 16, 24, 35, 45, 60, 80, 100]
export function recommendedBitrate({ width, height, fps }: Canvas) {
  const pixels = width * height
  if (pixels > 2560 * 1440) return fps > 30 ? 60e6 : 45e6
  if (pixels > 1920 * 1080) return fps > 30 ? 24e6 : 16e6
  return 6e6
}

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
  const { width, height, fps } = p.canvas
  const checks = await Promise.all(
    formats.map(async (format) => {
      try {
        return (
          (await canEncodeVideo(format.video, {
            width,
            height,
            frameRate: fps,
            quality: new Quality({ bitrate }),
          })) &&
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
