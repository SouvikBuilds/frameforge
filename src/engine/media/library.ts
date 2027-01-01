import type { InputAudioTrack } from 'mediabunny'
import { AudioSampleSink, CanvasSink, openInput } from '../decoder/input'
import { US } from '../timeline'
import type { SoundId } from '../../config/sounds'
import { soundFile } from '../audio/sfx'
import { uid, type Asset } from '../../types/project'
import { getMedia, lightKey, removeMedia, saveMedia } from '../../storage/local'
import { loadResource, parseCube } from '../renderer/resources'

/** Loudest value per bucket from 0 to 255, evenly spread over the file. */
export type Peaks = Uint8Array
/** A light copy has a small picture. Only the preview plays it. */
type Entry = { file: File; poster?: string; peaks?: Peaks; light?: File }
/** The stored preview blob is a JPEG poster for video and raw peaks for audio. */
async function entry(file: File, asset: Asset, preview?: Blob): Promise<Entry> {
  if (asset.kind === 'image' || asset.kind === 'lut') await loadResource(asset.id, asset.kind, file)
  if (!preview?.size) return { file }
  return asset.kind === 'audio'
    ? { file, peaks: new Uint8Array(await preview.arrayBuffer()) }
    : { file, poster: URL.createObjectURL(preview) }
}
const entries = new Map<string, Entry>()
export const media = (a: Asset) => entries.get(a.storageId)
export function releaseMedia() {
  for (const item of entries.values()) if (item.poster) URL.revokeObjectURL(item.poster)
  entries.clear()
  loadedSounds.clear()
}
export async function restoreMedia(assets: Asset[]) {
  const restored = new Map<string, Entry>()
  const sounds = new Map<SoundId, Entry>()
  for (const a of assets) {
    if (a.kind === 'audio' && a.sfx) {
      // A missing codec must not prevent the rest of the project from opening.
      const item =
        sounds.get(a.sfx) ??
        (await prepareSound(a.sfx)
          .then((result) => result.entry)
          .catch(() => undefined))
      if (item) {
        sounds.set(a.sfx, item)
        restored.set(a.storageId, item)
      }
      continue
    }
    const data = await getMedia(a.storageId)
    if (data && data.file.size === a.size) {
      const item = await entry(data.file, a, data.poster).catch(() => undefined)
      if (!item) continue
      const light = a.kind === 'video' ? await getMedia(lightKey(a.storageId)) : null
      if (light?.file.size) item.light = light.file
      restored.set(a.storageId, item)
    }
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
const still = (file: File, kind: 'image' | 'lut') => ({
  kind,
  id: uid(),
  storageId: uid(),
  name: file.name,
  mime: file.type,
  size: file.size,
  modified: file.lastModified,
  duration: 5 * US,
  firstUs: 0,
})
const jpeg = async (canvas: OffscreenCanvas | HTMLCanvasElement) =>
  'convertToBlob' in canvas
    ? canvas.convertToBlob({ type: 'image/jpeg', quality: 0.8 })
    : new Promise<Blob>((ok, no) =>
        canvas.toBlob((b) => (b ? ok(b) : no(Error('Thumbnail failed'))), 'image/jpeg', 0.8),
      )
async function inspectImage(file: File): Promise<{ asset: Asset; poster: Blob }> {
  const picture = await createImageBitmap(file).catch(() => {
    throw Error('This picture cannot be read. Use PNG, JPG or WebP.')
  })
  const { width, height } = picture
  try {
    if (width * height > 50_000_000) throw Error('Use a picture of up to 50 megapixels.')
    const fit = Math.min(320 / width, 180 / height)
    const canvas = new OffscreenCanvas(320, 180),
      ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#2a2d34'
    ctx.fillRect(0, 0, 320, 180)
    ctx.drawImage(picture, 160 - (width * fit) / 2, 90 - (height * fit) / 2, width * fit, height * fit)
    return { asset: { ...still(file, 'image'), kind: 'image', width, height }, poster: await jpeg(canvas) }
  } finally {
    picture.close()
  }
}
export const audioFormats = 'audio/*,.mp3,.wav,.m4a,.aac,.ogg,.flac'
const soundAdvice = 'Choose an audio file for SFX, such as MP3, WAV, M4A, AAC, OGG or FLAC.'

export async function inspectFile(file: File, audioOnly = false): Promise<{ asset: Asset; poster: Blob }> {
  if (!file.size || file.size > 20 * 1024 ** 3) throw Error('Choose a nonempty file up to 20 GB.')
  if (!audioOnly && /\.cube$/i.test(file.name)) {
    if (file.size > 20e6) throw Error('This color table is too large.')
    parseCube(await file.text())
    return { asset: { ...still(file, 'lut'), kind: 'lut' }, poster: new Blob([]) }
  }
  if (!audioOnly && file.type.startsWith('image/')) return inspectImage(file)
  if (!('VideoDecoder' in globalThis))
    throw Error('WebCodecs is unavailable. Use current desktop Chrome on a secure origin.')
  const input = openInput(file)
  try {
    if (!(await input.canRead())) {
      if (audioOnly) throw Error(soundAdvice)
      throw Error(
        'Unrecognized container. Choose MP4, MOV or WebM video, MP3, WAV, M4A, AAC, OGG or FLAC audio, or SRT or VTT subtitles.',
      )
    }
    const video = await input.getPrimaryVideoTrack(),
      audio = await input.getPrimaryAudioTrack()
    if (!video && audio) return await inspectAudio(file, audio)
    if (audioOnly) throw Error(soundAdvice)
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
    return { asset, poster: await jpeg(canvas) }
  } finally {
    input.dispose()
  }
}
// Built-in sounds use the same decoder and waveform as imported WAV files. One entry per sound.
async function prepareSound(id: SoundId) {
  const file = soundFile(id)
  const { asset, poster } = await inspectFile(file)
  if (asset.kind !== 'audio') throw Error('Cannot read this sound.')
  return { asset: { ...asset, sfx: id }, entry: await entry(file, asset, poster) }
}
// Repeated insertion and undo should never allocate more than one file per sound.
const loadedSounds = new Map<SoundId, Awaited<ReturnType<typeof prepareSound>>>()
export async function loadSound(id: SoundId) {
  const item = loadedSounds.get(id) ?? (await prepareSound(id))
  loadedSounds.set(id, item)
  entries.set(item.asset.storageId, item.entry)
  return item.asset
}
export async function ingest(file: File, original?: Asset, audioOnly = false) {
  const { asset, poster } = await inspectFile(file, audioOnly)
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
    if ('ramp' in original && original.ramp && (asset.kind === 'audio' || asset.kind === 'video'))
      asset.ramp = original.ramp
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
/** Adds a file that the editor made. The entry then uses the stored copy, so the temporary file can go. */
export async function adopt(file: File) {
  const result = await ingest(file)
  if (result.persisted) {
    const stored = await getMedia(result.asset.storageId)
    if (stored) entries.get(result.asset.storageId)!.file = stored.file
  }
  return result
}
export async function keepLight(asset: Asset, file: File) {
  const item = media(asset)
  if (!item) return
  const key = lightKey(asset.storageId)
  await saveMedia(key, file, new Blob([]))
  item.light = (await getMedia(key))?.file ?? file
}
export async function dropLight(asset: Asset) {
  const item = media(asset)
  if (item) delete item.light
  await removeMedia(lightKey(asset.storageId))
}
