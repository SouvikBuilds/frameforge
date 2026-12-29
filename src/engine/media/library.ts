import { US } from '../timeline'
import { uid, type Asset } from '../../types/project'
import { getMedia, saveMedia } from '../../storage/local'

type Entry = { file: File; poster?: string }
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
    if (data && data.file.size === a.size)
      restored.set(a.storageId, { file: data.file, poster: data.poster && URL.createObjectURL(data.poster) })
  }
  releaseMedia()
  for (const [key, value] of restored) entries.set(key, value)
}
async function checkPlayer(file: File) {
  const video = document.createElement('video'),
    url = URL.createObjectURL(file)
  try {
    await new Promise<void>((resolve, reject) => {
      const fail = () =>
        reject(Error('This browser cannot preview that video codec. Try H.264 MP4 or VP9 WebM.'))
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
export async function inspectFile(file: File) {
  if (!file.size || file.size > 20 * 1024 ** 3) throw Error('Choose a nonempty video up to 20 GB.')
  if (!('VideoDecoder' in globalThis))
    throw Error('WebCodecs is unavailable. Use current desktop Chrome on a secure origin.')
  const { CanvasSink, openInput } = await import('../decoder/input')
  const input = openInput(file)
  try {
    if (!(await input.canRead())) throw Error('Unrecognized container. Choose MP4, MOV or WebM video.')
    const video = await input.getPrimaryVideoTrack(),
      audio = await input.getPrimaryAudioTrack()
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
    await checkPlayer(file)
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
      original.width !== asset.width ||
      original.height !== asset.height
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
  entries.set(asset.storageId, { file, poster: URL.createObjectURL(poster) })
  return { asset, persisted }
}
