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
  WavOutputFormat,
  WebMOutputFormat,
  type InputAudioTrack,
  type InputVideoTrack,
} from 'mediabunny'
import { RATE } from '../audio/rate'
import { stretch } from '../audio/stretch'
import { readSound } from '../audio/render'
import { openInput } from '../decoder/input'
import { destination } from '../export/destination'
import { relayFor } from '../export/relay'
import { US } from '../timeline'
import { cutout } from './background'
import type { CopyKind, Report, ToolJob, ToolResult } from './job'
import { denoise, noiseOf } from './denoise'
import { backwards, framesBackwards, warp } from './retime'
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
/** A frozen frame can be made this long by dragging its edge. */
export const freezeSeconds = 10
const freezeRate = 30
async function videoCodec(alpha: boolean, width: number, height: number, bitrate: number) {
  const options = { width, height, quality: new Quality({ bitrate }) }
  // Transparency is stored next to the picture, which MP4 cannot do.
  if (alpha) {
    for (const codec of ['vp9', 'vp8'] as const) if (await canEncodeVideo(codec, options)) return codec
  } else for (const codec of ['avc', 'vp9'] as const) if (await canEncodeVideo(codec, options)) return codec
  throw Error('This browser cannot write the new clip.')
}
/** Writes a changed copy of one video with its sound, or of one sound. The copy starts at zero. */
export async function makeCopy(
  job: Extract<ToolJob, { task: 'copy' }>,
  report: Report,
): Promise<Extract<ToolResult, { copy: unknown }>> {
  const { assetId, from, to, how } = job
  const relay = await relayFor(job.files, job.reader)
  const input = openInput(job.files[assetId]!, relay?.(assetId))
  try {
    const track = await input.getPrimaryVideoTrack(),
      sound = how === 'freeze' ? null : await input.getPrimaryAudioTrack()
    if (!track && !sound) throw Error('This file has no picture or sound.')
    const first = await (track ?? sound)!.getFirstTimestamp(),
      start = first + from / US,
      end = first + to / US,
      length = end - start
    const curve = how === 'ramp' ? warp(job.curve ?? 'up', length) : null
    const total = how === 'freeze' ? freezeSeconds : (curve?.total ?? length)
    const picture = track && (await pictureOf(track, job, report, { first, start, end, curve }))
    const mp4 = picture?.codec === 'avc'
    const dest = await destination(job.temp, (total * ((picture?.bitrate ?? 0) + 1_600_000)) / 8)
    const output = new Output({
      format: !picture
        ? new WavOutputFormat()
        : mp4
          ? new Mp4OutputFormat({ fastStart: false })
          : new WebMOutputFormat(),
      target: dest.target,
    })
    if (picture) output.addVideoTrack(picture.video)
    const audioOptions = { numberOfChannels: 2, sampleRate: RATE, quality: new Quality({ bitrate: 192000 }) }
    const audioCodec = !picture
      ? 'pcm-s16'
      : mp4 && (await canEncodeAudio('aac', audioOptions))
        ? 'aac'
        : 'opus'
    const audio = sound
      ? new AudioSampleSource(
          audioCodec === 'pcm-s16'
            ? { codec: audioCodec }
            : { codec: audioCodec, quality: new Quality({ bitrate: 192000 }) },
        )
      : null
    if (audio) output.addAudioTrack(audio)
    try {
      await output.start()
      const chunks = sound && (await soundOf(sound, how, start, length, curve))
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
          if (!picture) report('draw', Math.min(1, heard / RATE / total))
        }
      }
      if (picture) {
        const { ctx, change, video } = picture
        let index = 0,
          waiting: number | null = null
        for await (const { canvas, at } of picture.frames()) {
          // A frame lasts until the next one, so uneven recordings keep their timing.
          if (waiting !== null) await video.add(waiting, at - waiting)
          ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height)
          ctx.drawImage(canvas, 0, 0)
          await change?.(ctx, canvas, index++)
          waiting = at
          await listen(at)
          report('draw', Math.min(1, at / total))
        }
        if (waiting === null) throw Error('No frames were found in this part of the video.')
        // A little longer than needed, so the last moment of the clip always has a picture.
        await video.add(waiting, total - waiting + 0.1)
      }
      await listen(Infinity)
      picture?.video.close()
      audio?.close()
      await output.finalize()
    } catch (error) {
      if (output.state === 'started') await output.cancel().catch(() => undefined)
      throw error
    }
    return { copy: await dest.read(), extension: !picture ? 'wav' : mp4 ? 'mp4' : 'webm' }
  } finally {
    input.dispose()
  }
}
type Span = { first: number; start: number; end: number; curve: ReturnType<typeof warp> | null }
/** Encoder, drawing surface and frames in their new order, with start times from zero. */
async function pictureOf(
  track: InputVideoTrack,
  { how }: { how: CopyKind },
  report: Report,
  { first, start, end, curve }: Span,
) {
  const [fullWidth, fullHeight] = [await track.getDisplayWidth(), await track.getDisplayHeight()]
  const scale = how === 'light' ? Math.min(1, lightHeight / Math.min(fullWidth, fullHeight)) : 1
  const width = even(fullWidth * scale),
    height = even(fullHeight * scale)
  // Copies of a cut-out person stay transparent.
  const alpha = how === 'background' || (await track.canBeTransparent())
  const read = (from: number, to: number, poolSize: number) =>
    new CanvasSink(track, { width, height, fit: 'fill', poolSize, alpha }).canvases(Math.max(first, from), to)
  const change: Change | null =
    how === 'background'
      ? await cutout(report)
      : how === 'steady'
        ? await steadier(read(start, end, 2), (t) => report('look', (t - start) / (end - start)))
        : null
  const { averagePacketRate } = await track.computePacketStats(90)
  const fps = Math.min(60, Math.max(1, averagePacketRate || 30))
  const bitrate = Math.round(
    Math.min(60e6, Math.max(1.5e6, width * height * fps * (how === 'light' ? 0.12 : 0.22))),
  )
  const codec = await videoCodec(alpha, width, height, bitrate)
  const ctx = new OffscreenCanvas(width, height).getContext('2d', { alpha })
  if (!ctx) throw Error('Offscreen rendering unavailable.')
  const video = new CanvasSource(ctx.canvas, {
    codec,
    quality: new Quality({ bitrate }),
    // A light copy is made for jumping around in it.
    keyFrameInterval: how === 'light' ? 0.5 : 2,
    alpha: alpha ? 'keep' : 'discard',
  })
  async function* frames() {
    if (how === 'freeze') {
      for await (const { canvas } of read(start, end, 1)) {
        for (let i = 0; i < freezeSeconds * freezeRate; i++) yield { canvas, at: i / freezeRate }
        return
      }
      return
    }
    if (how === 'reverse') {
      const held = Math.max(6, Math.min(60, Math.floor(250e6 / (4 * width * height))))
      yield* framesBackwards((from, to) => read(from, to, 0), start, end, held / fps)
      return
    }
    let last = -1
    for await (const { canvas, timestamp } of read(start, end, 2)) {
      const time = Math.max(0, timestamp - start),
        at = curve ? curve.toOut(time) : time
      // Fast parts would have more frames than any screen shows.
      if (curve && at - last < 1 / 61) continue
      last = at
      yield { canvas, at }
    }
  }
  return { video, ctx, change, codec, bitrate, frames }
}
async function soundOf(
  track: InputAudioTrack,
  how: CopyKind,
  start: number,
  length: number,
  curve: Span['curve'],
): Promise<AsyncGenerator<Float32Array>> {
  const count = Math.ceil(length * RATE)
  const read = () => readSound(start, count, track)
  if (how === 'reverse') return backwards((from, n) => readSound(start + from / RATE, n, track), count)
  if (how === 'denoise') return denoise(read(), await noiseOf(read()), count)
  if (curve) return stretch(read(), (n) => curve.toSource(n / RATE) * RATE, Math.ceil(curve.total * RATE))
  return read()
}
