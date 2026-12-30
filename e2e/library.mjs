// A portable project with an effect, filter, palette, monitor transform, transition and local sound cue.
import { strict as assert } from 'node:assert'
import { execFileSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { dir } from './fixture.mjs'
import { drawn, editorUrl, exportFile, frames, labelled, launch, pcm, stored } from './helpers.mjs'

mkdirSync(dir, { recursive: true })
const asset = dir + '/library-source.mp4'
execFileSync('ffmpeg', [
  ...'-v error -y -f lavfi -i color=0x64788c:size=480x270:rate=24:duration=2 -vf'.split(' '),
  'drawbox=0:0:100:60:0xc87828:fill,drawbox=180:100:120:70:white:fill,' + labelled,
  '-c:v',
  'libx264',
  '-crf',
  '4',
  asset,
])
const app = await launch()
const { page, byName, idle, browser } = app
const click = (name) => byName(name).click()
const field = (name) => page.getByLabel(name, { exact: true })
const clipCount = () => page.locator('[data-clip]').count()
try {
  await page.goto(editorUrl)
  await idle()
  await field('Import media files').setInputFiles(asset)
  await click('Add to timeline · library-source.mp4')
  await drawn(page)
  await field('Monitor zoom').selectOption('200')
  assert.equal((await page.locator('.picture').boundingBox()).width, 960)
  assert.equal(await field('Scale').inputValue(), '100')
  await field('Monitor zoom').selectOption('0')
  await click('Color')
  await click('Lagoon')
  await click('Effects')
  await click('Filters')
  await click('Honey')
  await click('Video')
  for (const name of ['Pixelate', 'RGB split', 'Film grain', 'Soft focus', 'Mirror']) {
    await click(name)
    await drawn(page)
  }
  await click('Resize and move selected layer')
  const picture = await page.locator('.picture').boundingBox()
  const corner = await page.locator('[data-corner=se]').boundingBox()
  const x = corner.x + corner.width / 2,
    y = corner.y + corner.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x - picture.width / 8, y - picture.height / 8, { steps: 6 })
  await page.mouse.up()
  const percent = () => field('Scale').inputValue().then(Number)
  assert.ok(Math.abs((await percent()) - 75) < 1)
  await click('Undo (⌘/Ctrl Z)')
  assert.equal(await percent(), 100)
  await click('Redo (⌘/Ctrl Shift Z)')
  await click('Finish resizing')
  await click('Media')
  await click('Add to timeline · library-source.mp4')
  await click('Effects')
  await click('Transitions')
  for (const name of ['Blinds', 'Center split', 'Diagonal wipe']) await click(name)
  assert.equal(await field('Transition length').inputValue(), '1')
  await click('SFX')
  await click('Add Air whoosh at playhead')
  await idle()
  await click('Add Low impact at playhead')
  await idle()
  assert.equal(await clipCount(), 4)
  await click('Undo (⌘/Ctrl Z)')
  assert.equal(await clipCount(), 3)
  await click('Add title at playhead (T)')
  await click('Color')
  await click('Arctic #3478ba')
  assert.equal(await field('Color').inputValue(), '#3478ba')
  await click('Undo (⌘/Ctrl Z)')
  await click('Undo (⌘/Ctrl Z)')
  const project = await stored(app)
  const [first, second] = project.sequence.tracks.find((t) => t.type === 'video').clips
  assert.equal(first.effect.kind, 'mirror')
  assert.equal(first.look.lut, 'style:lagoon')
  assert.equal(first.look.warmth, 0.65)
  assert.equal(second.dissolve.kind, 'diagonal')
  await page.reload()
  await idle()
  await drawn(page)
  assert.equal(await clipCount(), 3)
  const center = await page
    .locator('.picture canvas')
    .evaluate((canvas) => Array.from(canvas.getContext('2d').getImageData(240, 135, 1, 1).data))
  assert.ok(center[1] > 200, 'The bright center of the restored clip must be visible')
  const file = dir + '/library-export.mp4'
  await exportFile(app, 'MP4 · H.264 + AAC', file)
  const list = frames(file, 480, 270)
  assert.equal(list.length, 72)
  const at = (i, x, y) => [...list[i].subarray(3 * (480 * y + x), 3 * (480 * y + x + 1))]
  assert.ok(Math.max(...at(0, 30, 30)) < 5)
  assert.ok(at(0, 90, 62)[0] < 50 && at(0, 390, 62)[0] < 50)
  assert.ok(at(36, 30, 30)[0] > 150 && Math.max(...at(36, 440, 235)) < 5)
  assert.ok(at(71, 440, 235)[0] > 80)
  const sound = pcm(file)
  const loud = (a, b) => sound.slice(a * 48000, b * 48000).some((x) => Math.abs(x) > 0.02)
  assert.ok(!loud(0, 1.45) && loud(1.5, 2.3) && !loud(2.4, 3))
  console.log('Monitor drag, palette, effects, transition and SFX passed.')
} finally {
  await browser.close()
}
