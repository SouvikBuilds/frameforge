import {
  Quality,
  AudioSample,
  AudioSampleSource,
  BufferTarget,
  CanvasSink,
  CanvasSource,
  Mp4OutputFormat,
  Output,
  StreamTarget,
  WebMOutputFormat,
} from 'mediabunny'
import { openInput, type ReadBytes } from '../decoder/input'
import { mix, sampleAt, spanAudio, type Part } from '../audio/render'
import { RATE } from '../audio/rate'
import { levelAt } from '../audio/fade'
import { compose, type Drawable } from '../renderer/compose'
import { US, compile, frameUs, sampleTime, type MediaSpan, type SourceSpan, type Timeline } from '../timeline'
import { audioBitrate, type Job } from './options'
import { relayFor } from './relay'

const memoryLimit = 192 * 1024 * 1024
async function destination(temp: string, estimate: number) {
  let handle: FileSystemFileHandle | undefined
  let stream: FileSystemWritableFileStream | undefined
  try {
    // A short export fits in the bounded buffer. For larger files write progressively.
    if (estimate > 8 * 1024 * 1024) {
      const root = await navigator.storage.getDirectory()
      handle = await root.getFileHandle(temp, { create: true })
      stream = await handle.createWritable()
    }
  } catch {
    if (estimate > memoryLimit)
      throw Error(
        'This export requires browser file storage. Free storage or reduce the duration and bitrate.',
      )
  }
  if (handle && stream) {
    const writer = stream
    const target = new StreamTarget(
      new WritableStream({
        write: (chunk) => writer.write(chunk),
        close: () => writer.close(),
        abort: () => writer.abort(),
      }),
      { chunked: true, chunkSize: 2 ** 20 },
    )
    return { target, read: () => handle.getFile() }
  }
  // Kept as bytes, because Safari cannot reopen a worker's own Blob when the editor was opened as a file.
  const target = new BufferTarget()
  target.on('write', ({ end }) => {
    if (end > memoryLimit)
      throw Error('Memory export limit reached. Use a shorter sequence or enable local file storage.')
  })
  return { target, read: () => target.buffer! }
}
async function validate(file: Blob | ArrayBuffer, job: Job, total: number) {
  const input = openInput(file)
  try {
    const video = await input.getPrimaryVideoTrack(),
      audio = await input.getPrimaryAudioTrack()
    const { width, height, fps } = job.project.canvas
    if (
      !video ||
      (await video.getCodec()) !== job.format.video ||
      (await video.getDisplayWidth()) !== width ||
      (await video.getDisplayHeight()) !== height ||
      Math.abs((await video.computeDuration()) - total / US) > 1 / fps + 0.015 ||
      !!audio !== job.sound ||
      (audio &&
        ((await audio.getCodec()) !== job.format.audio ||
          Math.abs((await audio.computeDuration()) - total / US) > 0.12))
    )
      throw Error('The output failed track, codec, size or duration validation.')
    const sink = new CanvasSink(video, { width: 128, poolSize: 1 })
    if (!(await sink.getCanvas(await video.getFirstTimestamp())))
      throw Error('The output could not be decoded.')
  } finally {
    input.dispose()
  }
}
type OpenAsset = (id: string) => ReturnType<typeof openInput>
function* sourceTimes(span: Omit<MediaSpan, 'kind'>, frame: number, fps: number) {
  for (let i = frame; frameUs(i, fps) < span.to; i++)
    yield sampleTime(span.clip.inUs + frameUs(i, fps) - span.start, span.sourceOut, span.asset.firstUs)
}
// Frames of one clip on consecutive output frames. The pool of two canvases bounds decoded memory.
async function* spanFrames(span: Omit<MediaSpan, 'kind'>, open: OpenAsset, frame: number, fps: number) {
  const input = open(span.asset.id)
  try {
    const track = await input.getPrimaryVideoTrack()
    if (!track) throw Error('Video unavailable in ' + span.asset.name)
    const sink = new CanvasSink(track, { poolSize: 2 })
    for await (const image of sink.canvasesAtTimestamps(sourceTimes(span, frame, fps))) {
      if (!image) throw Error('Missing frame in ' + span.asset.name)
      yield image.canvas
    }
  } finally {
    input.dispose()
  }
}
function audioParts(timeline: Timeline, open: OpenAsset): Part[] {
  return timeline.sources.flatMap((lane) =>
    !lane.audible || !lane.track.gain
      ? []
      : (lane.spans as SourceSpan[])
          .filter((span) => span.asset.audio)
          .map((span) => ({
            start: sampleAt(span.from),
            end: sampleAt(span.to),
            gain: lane.track.gain,
            envelope: (offset: number) => levelAt(span, span.from + (offset * US) / RATE),
            open: async function* () {
              const input = open(span.asset.id)
              try {
                yield* spanAudio(span, await input.getPrimaryAudioTrack())
              } finally {
                input.dispose()
              }
            },
          })),
  )
}
export async function encode(job: Job, progress: (fraction: number) => void) {
  const { project, files, format, sound, bitrate } = job
  const { width, height, fps } = project.canvas
  const timeline = compile(project)
  const relay = await relayFor(files, job.reader)
  const openAsset: OpenAsset = (id) => openInput(files[id]!, relay?.(id) satisfies ReadBytes | undefined)
  if (!timeline.total) throw Error('Add a clip before exporting.')
  const surface = new OffscreenCanvas(width, height),
    ctx = surface.getContext('2d', { alpha: false })
  if (!ctx) throw Error('Offscreen rendering unavailable.')
  const dest = await destination(job.temp, ((timeline.total / US) * (bitrate + 160000)) / 8)
  const output = new Output({
    format: format.ext === 'mp4' ? new Mp4OutputFormat({ fastStart: false }) : new WebMOutputFormat(),
    target: dest.target,
  })
  const video = new CanvasSource(surface, {
    codec: format.video,
    quality: new Quality({ bitrate }),
    keyFrameInterval: 2,
    // Safari writes limited range pixels but describes them as full range, which players show washed out.
    onEncodedPacket: (_, meta) => {
      const config = meta?.decoderConfig
      if (format.video === 'avc' && config?.colorSpace?.fullRange)
        config.colorSpace = { ...config.colorSpace, fullRange: false }
    },
  })
  const audio = sound
    ? new AudioSampleSource({ codec: format.audio, quality: new Quality({ bitrate: audioBitrate }) })
    : null
  output.addVideoTrack(video, { frameRate: fps })
  if (audio) output.addAudioTrack(audio)
  const samples = audio ? mix(audioParts(timeline, openAsset), sampleAt(timeline.total)) : null
  const open = new Map<string, { span: Omit<MediaSpan, 'kind'>; frames: ReturnType<typeof spanFrames> }>()
  let stage = 'Initializing encoders'
  let audioTime = 0,
    last = -1
  const advance = async (until: number) => {
    if (!audio || !samples) return
    while (audioTime < until) {
      const next = await samples.next()
      if (next.done) break
      const sample = new AudioSample({
        format: 'f32',
        data: next.value.samples,
        numberOfChannels: 2,
        sampleRate: RATE,
        timestamp: next.value.start / RATE,
      })
      try {
        await audio.add(sample)
        audioTime = sample.timestamp + sample.duration
      } finally {
        sample.close()
      }
    }
  }
  const picture = async (span: Omit<MediaSpan, 'kind'>, frame: number) => {
    const { clip, asset } = span
    stage = 'Decoding ' + asset.name
    let source = open.get(clip.id)
    if (!source) {
      source = { span, frames: spanFrames(span, openAsset, frame, fps) }
      open.set(clip.id, source)
    }
    const next = await source.frames.next()
    if (next.done) throw Error('No frame at ' + (frame / fps).toFixed(3) + ' s.')
    return { image: next.value, visual: clip.visual }
  }
  try {
    await output.start()
    for (let frame = 0; frameUs(frame, fps) < timeline.total; frame++) {
      const t = frameUs(frame, fps),
        end = Math.min(timeline.total, frameUs(frame + 1, fps))
      for (const [id, { span, frames }] of open)
        if (span.to <= t) {
          open.delete(id)
          await frames.return(undefined)
        }
      const layers: Drawable[] = []
      for (const layer of timeline.layers(t)) {
        if (layer.kind === 'title') {
          const { title, durationUs } = layer.clip
          layers.push({ title, localUs: layer.localUs, durationUs })
          continue
        }
        if (layer.kind === 'dissolve') {
          const outgoing = await picture(layer.outgoing, frame),
            incoming = await picture(layer, frame)
          layers.push({ outgoing, incoming, progress: layer.progress })
        } else layers.push(await picture(layer, frame))
      }
      compose(ctx, layers, project.canvas)
      stage = 'Encoding video'
      await video.add(t / US, (end - t) / US)
      stage = 'Rendering audio'
      await advance(end / US)
      if (performance.now() - last > 90) {
        last = performance.now()
        progress((end / timeline.total) * 0.97)
      }
    }
    await advance(Infinity)
    video.close()
    audio?.close()
    stage = 'Finalizing file'
    await output.finalize()
    progress(0.98)
    stage = 'Checking encoded file'
    const file = await dest.read()
    await validate(file, job, timeline.total)
    return file
  } catch (error) {
    if (output.state === 'started') await output.cancel().catch(() => undefined)
    throw Error(stage + ' failed. ' + (error instanceof Error ? error.message : String(error)))
  } finally {
    for (const { frames } of open.values()) await frames.return(undefined).catch(() => undefined)
    await samples?.return(undefined).catch(() => undefined)
  }
}
