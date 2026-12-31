import { strict as assert } from 'node:assert'
import { execFileSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { dir } from './fixture.mjs'
import { editorUrl, frames, launch, probe } from './helpers.mjs'

mkdirSync(dir, { recursive: true })
const source = dir + '/uhd-source.mp4'
// Alternating one-pixel columns disappear on a 1080p round trip, even if the file says 3840 × 2160.
execFileSync('ffmpeg', [
  ...'-v error -y -f lavfi -i'.split(' '),
  "nullsrc=s=256x256:r=24:d=0.75,geq=lum='40+170*mod(X,2)':cb=128:cr=128,pad=3840:2160:128:128:gray",
  ...'-f lavfi -i sine=frequency=500:sample_rate=48000:duration=0.75 -c:v libx264 -preset ultrafast -crf 10 -c:a aac'.split(
    ' ',
  ),
  source,
])
const detailCrop = 'crop=64:64:192:192'
const [original] = frames(source, 64, 64, detailCrop)
assert.ok(original[3] - original[0] > 120, 'Missing one-pixel columns in the source')
const { browser, page, byName, idle } = await launch()
const field = (name) => page.getByLabel(name, { exact: true })
const click = (name) => byName(name).click()
async function checkExport(name) {
  assert.equal(await field('Video bitrate').inputValue(), '45000000')
  assert.match(await page.locator('dialog .summary').innerText(), /3840 × 2160.*24 fps/)
  await field('Format').selectOption({ label: 'MP4 · H.264 + AAC' })
  await click('Start export')
  await byName('Download video').waitFor({ timeout: 60000 })
  const [download] = await Promise.all([page.waitForEvent('download'), click('Download video')])
  const file = dir + '/' + name + '.mp4'
  await download.saveAs(file)
  await click('Done')
  const { streams } = probe(file)
  const video = streams.find((s) => s.codec_type === 'video')
  assert.deepEqual([video.width, video.height, video.codec_name], [3840, 2160, 'h264'])
  assert.ok(streams.some((s) => s.codec_name === 'aac'))
  const detail = frames(file, 64, 64, detailCrop)
  assert.equal(detail.length, 12)
  for (const frame of detail) assert.ok(frame[3] - frame[0] > 120, 'Lost fine detail in ' + name)
}
try {
  await page.goto(editorUrl)
  await idle()
  await field('Import media files').setInputFiles(source)
  await click('Add to timeline · uhd-source.mp4')
  await field('Source in seconds or frames').fill('0.25')
  await field('Source in seconds or frames').press('Enter')
  await click('Sequence')
  assert.equal(await field('Video shape').inputValue(), '4K Wide 16:9')
  await click('Export')
  await checkExport('uhd-default')
  // Simulate a project created with the old HD cap, keeping its original 4K asset.
  await field('Video shape').selectOption('Wide 16:9')
  await click('Export')
  assert.equal(await field('Video bitrate').inputValue(), '6000000')
  await field('Resolution').selectOption({ label: '4K UHD · 3840 × 2160' })
  await checkExport('uhd-override')
  assert.equal(await field('Video shape').inputValue(), 'Wide 16:9')
} finally {
  await browser.close()
}
