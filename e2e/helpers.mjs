import { execFileSync } from 'node:child_process'
import { chromium, firefox } from 'playwright'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

export const editorUrl = process.env.EDITOR_URL || pathToFileURL(resolve('../FrameForge.html')).href
export async function launch() {
  const browser =
    process.env.BROWSER === 'firefox'
      ? await firefox.launch()
      : await chromium.launch({ channel: process.env.CHROME_CHANNEL || 'chrome' })
  const page = await browser.newPage({ acceptDownloads: true, viewport: { width: 1440, height: 900 } })
  page.setDefaultTimeout(15000)
  page.on('pageerror', (e) => console.error('page error', e.message))
  const byName = (name) => page.getByRole('button', { name, exact: true })
  const idle = () => page.locator('.busy').waitFor({ state: 'hidden' })
  return { browser, page, byName, idle }
}
/** Exports through the dialog and saves the download. */
export async function exportFile({ page, byName }, format, path) {
  await byName('Export').click()
  await byName('Start export').waitFor()
  await page.waitForFunction(() => document.querySelector('select[aria-label=Format]')?.options.length > 1)
  await page.getByLabel('Format').selectOption({ label: format })
  await byName('Start export').click()
  await byName('Download video').waitFor({ timeout: 40000 })
  const [download] = await Promise.all([page.waitForEvent('download'), byName('Download video').click()])
  await download.saveAs(path)
  await byName('Done').click()
}
/** RGB frames of a small test artifact. */
export function frames(file, width, height, filter = 'null') {
  const size = width * height * 3
  const bytes = execFileSync(
    'ffmpeg',
    ['-v', 'error', '-xerror', '-i', file, '-vf', filter, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'],
    { maxBuffer: 200_000_000 },
  )
  return Array.from({ length: bytes.length / size }, (_, i) => bytes.subarray(i * size, (i + 1) * size))
}
/** One channel at its real level. FFmpeg's own stereo downmix adds 3 dB. */
export function pcm(file, channel = 0) {
  const bytes = execFileSync(
    'ffmpeg',
    ['-v', 'error', '-i', file, '-vn', '-af', 'pan=mono|c0=c' + channel, '-ar', '48000', '-f', 'f32le', '-'],
    { maxBuffer: 50_000_000 },
  )
  return new Float32Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length))
}
/** Amplitude of one frequency between two times in seconds. */
export function tone(samples, hz, from, to) {
  let re = 0,
    im = 0
  const a = Math.round(from * 48000),
    b = Math.round(to * 48000)
  for (let i = a; i < b; i++) {
    re += samples[i] * Math.cos((2 * Math.PI * hz * i) / 48000)
    im += samples[i] * Math.sin((2 * Math.PI * hz * i) / 48000)
  }
  return (2 * Math.hypot(re, im)) / (b - a)
}
export const probe = (file) =>
  JSON.parse(
    execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', file], {
      encoding: 'utf8',
    }),
  )
