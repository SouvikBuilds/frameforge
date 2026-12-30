import { strict as assert } from 'node:assert'
import { execFileSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { dir } from './fixture.mjs'
import { editorUrl, exportFile, frames, launch, stored } from './helpers.mjs'

mkdirSync(dir, { recursive: true })
const source = dir + '/subtitle-background.mp4'
execFileSync('ffmpeg', [
  '-loglevel',
  'error',
  '-y',
  '-f',
  'lavfi',
  '-i',
  'color=black:s=480x270:r=24:d=3',
  '-c:v',
  'libx264',
  '-pix_fmt',
  'yuv420p',
  source,
])
const srt =
  '1\r\n00:00:00,500 --> 00:00:01,500\r\nFirst line\r\nSecond line\r\n\r\n' +
  '2\r\n00:00:02,000 --> 00:00:02,750\r\nLast caption'
const app = await launch()
const { browser, page, byName, idle } = app
try {
  await page.goto(editorUrl)
  await idle()
  const input = page.getByLabel('Import media files')
  assert.match(await input.getAttribute('accept'), /\.srt/)
  await input.setInputFiles(source)
  await byName('Add to timeline · subtitle-background.mp4').click()
  await byName('Subtitles').click()
  assert.ok(await byName('Create subtitles').isDisabled(), 'Source is silent')
  const [picker] = await Promise.all([
    page.waitForEvent('filechooser'),
    byName('Import subtitle file').click(),
  ])
  await picker.setFiles({ name: 'example.SRT', mimeType: 'application/x-subrip', buffer: Buffer.from(srt) })
  await byName('Hide example.SRT').waitFor()
  assert.equal(await page.getByLabel('Title text').inputValue(), 'First line\nSecond line')
  await byName('Undo (⌘/Ctrl Z)').click()
  assert.equal(await page.locator('.title-clip').count(), 0)
  await byName('Redo (⌘/Ctrl Shift Z)').click()
  const project = await stored(app)
  assert.equal(project.assets.length, 1)
  assert.deepEqual(
    project.sequence.tracks.at(-1).clips.map((c) => [c.startUs, c.durationUs]),
    [
      [500000, 1000000],
      [2000000, 750000],
    ],
  )
  await page.reload()
  await idle()
  await byName('Hide example.SRT').waitFor()
  const out = dir + '/subtitles.mp4'
  await exportFile(app, 'MP4 · H.264', out)
  const decoded = frames(out, 480, 270)
  assert.equal(decoded.length, 72)
  decoded.forEach((frame, i) => {
    const caption = (i >= 12 && i < 36) || (i >= 48 && i < 66)
    assert.equal(
      frame.some((value) => value > 200),
      caption,
      'Caption visibility on frame ' + i,
    )
  })
  await input.setInputFiles({ name: 'bad.srt', mimeType: '', buffer: Buffer.from('Bad timing') })
  await page.getByRole('alert').filter({ hasText: 'bad.srt' }).waitFor()
  await byName('Dismiss').click()
  await page.locator('.timeline').evaluate((el) => {
    const dataTransfer = new DataTransfer()
    dataTransfer.items.add(new File(['WEBVTT\n\n00:01.500 --> 00:02.000\nGap'], 'extra.vtt'))
    el.dispatchEvent(new DragEvent('drop', { bubbles: true, dataTransfer }))
  })
  await byName('Hide extra.vtt').waitFor()
  assert.equal(await page.getByLabel('Title text').inputValue(), 'Gap')
  console.log('Picker, undo/redo, reload, 72 exported frames, invalid file and WebVTT drop passed')
} finally {
  await browser.close()
}
