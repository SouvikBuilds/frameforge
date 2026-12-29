import {
  AudioSample,
  AudioSampleSource,
  canEncodeAudio,
  canEncodeVideo,
  CanvasSink,
  CanvasSource,
  Mp4OutputFormat,
  Output,
  Quality,
  WebMOutputFormat,
} from 'mediabunny'
import { RATE } from '../audio/rate'
import { readSound } from '../audio/render'
import { openInput } from '../decoder/input'
import { destination } from '../export/destination'
import { relayFor } from '../export/relay'
import { US } from '../timeline'
import { cutout } from './background'
import type { CopyKind, Report, ToolJob, ToolResult } from './job'
import { steadier } from './steady'

type Surface = OffscreenCanvasRenderingContext2D
/** Changes a frame that is already drawn on the surface. */
export type Change = (
  ctx: Surface,
  image: HTMLCanvasElement | OffscreenCanvas,
  index: number,
) => void | Promise<void>
const even = (n: number) => Math.max(2, 2 * Math.round(n / 2))
const lightHeight = 540
async function videoCodec(how: CopyKind, width: number, height: number, bitrate: number) {
  const options = { width, height, quality: new Quality({ bitrate }) }
  // Transparency is stored next to the picture, which MP4 cannot do.
  if (how === 'background') {
    for (const codec of ['vp9', 'vp8'] as const) if (await canEncodeVideo(codec, options)) return codec
  } else for (const codec of ['avc', 'vp9'] as const) if (await canEncodeVideo(codec, options)) return codec
  throw Error('This browser cannot write the new clip.')
}
/** Writes a changed copy of one video with its sound. The copy starts at zero. */
export async function makeCopy(
  job: Extract<ToolJob, { task: 'copy' }>,
  report: Report,
): Promise<Extract<ToolResult, { copy: unknown }>> {
  const { assetId, from, to, how } = job
  const relay = await relayFor(job.files, job.reader)
  const input = openInput(job.files[assetId]!, relay?.(assetId))
  try {
    const track = await input.getPrimaryVideoTrack(),
      sound = await input.getPrimaryAudioTrack()
    if (!track) throw Error('This file has no video.')
    const first = await track.getFirstTimestamp(),
      start = first + from / US,
      end = first + to / US
    const [fullWidth, fullHeight] = [await track.getDisplayWidth(), await track.getDisplayHeight()]
    const scale = how === 'light' ? Math.min(1, lightHeight / Math.min(fullWidth, fullHeight)) : 1
    const width = even(fullWidth * scale),
      height = even(fullHeight * scale)
    const frames = () =>
      new CanvasSink(track, { width, height, fit: 'fill', poolSize: 2 }).canvases(Math.max(first, start), end)
    const change: Change | null =
      how === 'background'
        ? await cutout(report)
        : how === 'steady'
          ? await steadier(frames(), (t) => report('look', (t - start) / (end - start)))
          : null
    const { averagePacketRate } = await track.computePacketStats(90)
    const fps = Math.min(60, Math.max(1, averagePacketRate || 30))
    const bitrate = Math.round(
      Math.min(60e6, Math.max(1.5e6, width * height * fps * (how === 'light' ? 0.12 : 0.22))),
    )
    const codec = await videoCodec(how, width, height, bitrate)
    const mp4 = codec === 'avc'
    const surface = new OffscreenCanvas(width, height),
      ctx = surface.getContext('2d', { alpha: how === 'background' })
    if (!ctx) throw Error('Offscreen rendering unavailable.')
    const dest = await destination(job.temp, ((end - start) * bitrate) / 8)
    const output = new Output({
      format: mp4 ? new Mp4OutputFormat({ fastStart: false }) : new WebMOutputFormat(),
      target: dest.target,
    })
    const video = new CanvasSource(surface, {
      codec,
      quality: new Quality({ bitrate }),
      // A light copy is made for jumping around in it.
      keyFrameInterval: how === 'light' ? 0.5 : 2,
      alpha: how === 'background' ? 'keep' : 'discard',
    })
    output.addVideoTrack(video)
    const audioOptions = { numberOfChannels: 2, sampleRate: RATE, quality: new Quality({ bitrate: 192000 }) }
    const audioCodec = mp4 && (await canEncodeAudio('aac', audioOptions)) ? 'aac' : 'opus'
    const audio = sound
      ? new AudioSampleSource({ codec: audioCodec, quality: new Quality({ bitrate: 192000 }) })
      : null
    if (audio) output.addAudioTrack(audio)
    try {
      await output.start()
      const chunks = audio && readSound(start, Math.ceil((end - start) * RATE), sound)
      let heard = 0
      const listen = async (until: number) => {
        while (audio && chunks && heard / RATE < until) {
          const next = await chunks.next()
          if (next.done) return
          const sample = new AudioSample({
            format: 'f32',
            data: next.value as Float32Array<ArrayBuffer>,
            numberOfChannels: 2,
            sampleRate: RATE,
            timestamp: heard / RATE,
          })
          heard += next.value.length / 2
          await audio.add(sample)
          sample.close()
        }
      }
      let index = 0,
        waiting: number | null = null
      for await (const { canvas, timestamp } of frames()) {
        const t = Math.max(0, timestamp - start)
        // A frame lasts until the next one, so uneven recordings keep their timing.
        if (waiting !== null) await video.add(waiting, t - waiting)
        ctx.clearRect(0, 0, width, height)
        ctx.drawImage(canvas, 0, 0)
        await change?.(ctx, canvas, index++)
        waiting = t
        await listen(t)
        report('draw', Math.min(1, t / (end - start)))
      }
      if (waiting === null) throw Error('No frames were found in this part of the video.')
      // A little longer than needed, so the last moment of the clip always has a picture.
      await video.add(waiting, end - start - waiting + 0.1)
      await listen(Infinity)
      video.close()
      audio?.close()
      await output.finalize()
    } catch (error) {
      if (output.state === 'started') await output.cancel().catch(() => undefined)
      throw error
    }
    return { copy: await dest.read(), extension: mp4 ? 'mp4' : 'webm' }
  } finally {
    input.dispose()
  }
}
