import type { InputAudioTrack } from 'mediabunny'
import { US } from '../timeline'
import { uid, type Asset } from '../../types/project'
import { getMedia, saveMedia } from '../../storage/local'

/** Loudest value per bucket from 0 to 255, evenly spread over the file. */
export type Peaks = Uint8Array
type Entry = { file: File; poster?: string; peaks?: Peaks }
/** The stored preview blob is a JPEG poster for video and raw peaks for audio. */
async function entry(file: File, asset: Asset, preview?: Blob): Promise<Entry> {
  if (!preview) return { file }
  return asset.kind === 'audio'
    ? { file, peaks: new Uint8Array(await preview.arrayBuffer()) }
    : { file, poster: URL.createObjectURL(preview) }
}
const entries = new Map<string, Entry>()
export const media = (a: Asset) => entries.get(a.storageId)
export function releaseMedia() {
  for (const item of entries.values()) if (item.poster) URL.revokeObjectURL(item.poster)
  entries.clear()
}
export async function restoreMedia(assets: Asset[]) {
  const restored = new Map<string, Entry>()
  for (const a of assets) {
    const data = await getMedia(a.storageId)
    if (data && data.file.size === a.size) restored.set(a.storageId, await entry(data.file, a, data.poster))
  }
  releaseMedia()
  for (const [key, value] of restored) entries.set(key, value)
}
async function checkPlayer(file: File, advice: string) {
  const video = document.createElement('video'),
    url = URL.createObjectURL(file)
  try {
    await new Promise<void>((resolve, reject) => {
      const fail = () => reject(Error('This browser cannot preview that codec. ' + advice))
      const timer = setTimeout(fail, 15000)
      video.onloadeddata = () => {
        clearTimeout(timer)
        resolve()
      }
      video.onerror = () => {
        clearTimeout(timer)
        fail()
      }
      video.preload = 'auto'
      video.src = url
    })
  } finally {
    video.removeAttribute('src')
    video.load()
    URL.revokeObjectURL(url)
  }
}
async function inspectAudio(file: File, track: InputAudioTrack): Promise<{ asset: Asset; poster: Blob }> {
  const channels = await track.getNumberOfChannels(),
    rate = await track.getSampleRate()
  if (!(await track.canDecode()) || channels > 2)
    throw Error('Use a browser-compatible mono or stereo audio file.')
  // Some encoders start before zero. Players skip that part, so the editor does too.
  const first = Math.max(0, await track.getFirstTimestamp())
  const seconds = (await track.computeDuration()) - first,
    duration = Math.round(seconds * US)
  if (!Number.isSafeInteger(duration) || duration < 1 || duration > 86400 * US)
    throw Error('Unsupported duration. Use audio up to 24 hours.')
  await checkPlayer(file, 'Try MP3, WAV or M4A.')
  const { AudioSampleSink } = await import('../decoder/input')
  const perSecond = Math.min(100, 60000 / seconds)
  const peaks = new Uint8Array(Math.max(1, Math.ceil(seconds * perSecond)))
  for await (const sample of new AudioSampleSink(track).samples(first)) {
    try {
      const data = new Float32Array(sample.numberOfFrames)
      for (let planeIndex = 0; planeIndex < sample.numberOfChannels; planeIndex++) {
        sample.copyTo(data, { planeIndex, format: 'f32-planar' })
        data.forEach((v, i) => {
          const at = Math.floor((sample.timestamp - first + i / sample.sampleRate) * perSecond)
          const level = Math.min(255, Math.round(Math.abs(v) * 255))
          if (level > (peaks[at] ?? 255)) peaks[at] = level
        })
      }
    } finally {
      sample.close()
    }
  }
  const asset: Asset = {
    kind: 'audio',
    id: uid(),
    storageId: uid(),
    name: file.name,
    mime: file.type,
    size: file.size,
    modified: file.lastModified,
    duration,
    firstUs: Math.round(first * US),
    audio: { codec: (await track.getCodec()) ?? 'unknown', channels, rate },
  }
  return { asset, poster: new Blob([peaks]) }
}
export async function inspectFile(file: File) {
  if (!file.size || file.size > 20 * 1024 ** 3) throw Error('Choose a nonempty file up to 20 GB.')
  if (!('VideoDecoder' in globalThis))
    throw Error('WebCodecs is unavailable. Use current desktop Chrome on a secure origin.')
  const { CanvasSink, openInput } = await import('../decoder/input')
  const input = openInput(file)
  try {
    if (!(await input.canRead()))
      throw Error(
        'Unrecognized container. Choose MP4, MOV or WebM video, or MP3, WAV, M4A, AAC, OGG or FLAC audio.',
      )
    const video = await input.getPrimaryVideoTrack(),
      audio = await input.getPrimaryAudioTrack()
    if (!video && audio) return await inspectAudio(file, audio)
    if (!video || !(await video.canDecode()))
      throw Error('No decodable video track. Try H.264 MP4 or VP9 WebM.')
    if (audio && (!(await audio.canDecode()) || (await audio.getNumberOfChannels()) > 2))
      throw Error('Use a browser-compatible mono or stereo soundtrack.')
    const first = await video.getFirstTimestamp()
    const duration = Math.round(
      (((await video.getDurationFromMetadata()) ?? (await video.computeDuration())) - first) * US,
    )
    const width = await video.getDisplayWidth(),
      height = await video.getDisplayHeight()
    if (
      !Number.isSafeInteger(duration) ||
      duration < 1 ||
      duration > 86400 * US ||
      width * height > 36_000_000
    )
      throw Error('Unsupported duration or frame size. Use a video up to 24 hours and 36 megapixels.')
    const stats = await video.computePacketStats(90)
    const fps = Number.isFinite(stats.averagePacketRate)
      ? Math.round(stats.averagePacketRate * 1000) / 1000
      : 0
    const asset: Asset = {
      kind: 'video',
      id: uid(),
      storageId: uid(),
      name: file.name,
      mime: file.type,
      size: file.size,
      modified: file.lastModified,
      duration,
      firstUs: Math.round(first * US),
      width,
      height,
      fps,
      codec: (await video.getCodec()) ?? 'unknown',
      audio: audio
        ? {
            codec: (await audio.getCodec()) ?? 'unknown',
            channels: await audio.getNumberOfChannels(),
            rate: await audio.getSampleRate(),
          }
        : null,
    }
    await checkPlayer(file, 'Try H.264 MP4 or VP9 WebM.')
    const frame = await new CanvasSink(video, {
      width: 320,
      height: 180,
      fit: 'contain',
      poolSize: 1,
    }).getCanvas(first + Math.min(0.4, duration / US / 4))
    if (!frame) throw Error('The first video frame could not be decoded.')
    const canvas = frame.canvas
    const poster =
      'convertToBlob' in canvas
        ? await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.8 })
        : await new Promise<Blob>((ok, no) =>
            canvas.toBlob((b) => (b ? ok(b) : no(Error('Thumbnail failed'))), 'image/jpeg', 0.8),
          )
    return { asset, poster }
  } finally {
    input.dispose()
  }
}
export async function ingest(file: File, original?: Asset) {
  const { asset, poster } = await inspectFile(file)
  if (original) {
    if (
      original.size !== asset.size ||
      original.duration !== asset.duration ||
      original.kind !== asset.kind ||
      (original.kind === 'video' &&
        asset.kind === 'video' &&
        (original.width !== asset.width || original.height !== asset.height))
    )
      throw Error('Relink with the original file. Its size, dimensions or duration differ.')
    asset.id = original.id
  }
  let persisted = true
  try {
    await saveMedia(asset.storageId, file, poster)
  } catch {
    persisted = false
  }
  entries.set(asset.storageId, await entry(file, asset, poster))
  return { asset, persisted }
}
