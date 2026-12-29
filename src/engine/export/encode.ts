import {
  Quality,
  AudioSample,
  AudioSampleSource,
  CanvasSink,
  CanvasSource,
  Mp4OutputFormat,
  Output,
  WebMOutputFormat,
} from 'mediabunny'
import { openInput, type ReadBytes } from '../decoder/input'
import { audioParts, type OpenAsset } from '../audio/parts'
import { mix, sampleAt } from '../audio/render'
import { RATE } from '../audio/rate'
import { compose } from '../renderer/compose'
import { loadResource } from '../renderer/resources'
import { US, compile, frameCount, frameUs } from '../timeline'
import { destination } from './destination'
import { audioBitrate, type Job } from './options'
import { frameReader } from './frames'
import { relayFor } from './relay'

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
export async function encode(job: Job, progress: (fraction: number) => void) {
  const { project, files, format, sound, bitrate } = job
  const { width, height, fps } = project.canvas
  const timeline = compile(project)
  const relay = await relayFor(files, job.reader)
  const openAsset: OpenAsset = (id) => openInput(files[id]!, relay?.(id) satisfies ReadBytes | undefined)
  if (!timeline.total) throw Error('Add a clip before exporting.')
  for (const { id, kind, name, size } of project.assets) {
    const file = files[id]
    if (!file || (kind !== 'image' && kind !== 'lut')) continue
    // The page reads the bytes where the worker cannot.
    const read = relay?.(id)
    await loadResource(id, kind, read ? new Uint8Array(await read(0, size)).buffer : file).catch(() => {
      throw Error('Could not read ' + name + '.')
    })
  }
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
  const reader = frameReader(timeline, openAsset, fps)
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
  try {
    await output.start()
    const count = frameCount(timeline.total, fps)
    for (let frame = 0; frame < count; frame++) {
      const t = frameUs(frame, fps),
        end = Math.min(timeline.total, frameUs(frame + 1, fps))
      stage = 'Decoding'
      const layers = await reader.layers(frame)
      stage = 'Drawing'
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
    if (stage === 'Decoding') stage += ' ' + reader.current
    throw Error(stage + ' failed. ' + (error instanceof Error ? error.message : String(error)))
  } finally {
    await reader.close()
    await samples?.return(undefined).catch(() => undefined)
  }
}
