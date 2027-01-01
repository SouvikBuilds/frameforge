// Imported and built-in sound effects share playhead placement and the export mixer.
import { strict as assert } from 'node:assert'
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync } from 'node:fs'
import { dir } from './fixture.mjs'
import { editorUrl, exportFile, launch, pcm, shot, stored, tone } from './helpers.mjs'

mkdirSync(dir, { recursive: true })
const make = (source, name) => {
  const path = dir + '/' + name
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', source, path])
  return path
}
const video = make('color=black:s=320x180:r=24:d=2', 'sfx-silent.mp4')
const wav = make('sine=frequency=850:sample_rate=44100:duration=0.25', 'accent.wav')
const mp3 = make('sine=frequency=600:duration=2', 'preview.mp3')

const app = await launch()
const { browser, page, byName, idle } = app
const click = (name) => byName(name).click()
const count = () => page.locator('.sound-item').count()
try {
  await page.goto(editorUrl)
  await idle()
  await page.getByLabel('Import media files').setInputFiles(video)
  await click('Add to timeline · sfx-silent.mp4')
  await shot(page, 12)
  await click('SFX')
  assert.equal(await count(), 8)
  const [picker] = await Promise.all([page.waitForEvent('filechooser'), click('Import SFX')])
  assert.ok(picker.isMultiple())
  await picker.setFiles([mp3, video])
  await page.getByRole('alert').filter({ hasText: 'Choose an audio file' }).waitFor()
  await click('Dismiss')
  await click('Preview preview.mp3')
  await click('Stop preview.mp3')
  assert.equal(await count(), 1)
  await page.locator('.sound-panel').evaluate(
    (panel, bytes) => {
      const dataTransfer = new DataTransfer()
      dataTransfer.items.add(new File([bytes], 'accent.wav', { type: 'audio/wav' }))
      panel.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer }))
    },
    new Uint8Array(readFileSync(wav)),
  )
  await byName('Preview accent.wav').waitFor()
  assert.equal(await count(), 2)
  assert.equal(await page.locator('.audio-clip').count(), 0)
  await page.getByLabel('Search imported sounds').fill('ACCENT')
  assert.equal(await count(), 1)
  await click('Add accent.wav at playhead')
  await click('Built-in')
  await click('Add Air whoosh at playhead')
  await idle()
  await click('Undo (⌘/Ctrl Z)')
  assert.equal(await page.locator('.audio-clip').count(), 1)
  await click('Redo (⌘/Ctrl Shift Z)')
  const project = await stored(app)
  assert.equal(project.assets.length, 4)
  const audio = project.sequence.tracks.filter((t) => t.type === 'audio')
  assert.deepEqual(
    audio.map((t) => t.clips[0].startUs),
    [500000, 500000],
  )
  await page.reload()
  await idle()
  await click('SFX')
  await click('Imported')
  assert.equal(await count(), 2)
  assert.ok(await byName('Preview accent.wav').isEnabled())
  const out = dir + '/sfx.mp4'
  await exportFile(app, 'MP4 · H.264 + AAC', out)
  const samples = pcm(out)
  assert.ok(tone(samples, 850, 0.52, 0.7) > 0.1, 'Imported WAV')
  assert.ok(
    samples.slice(0.85 * 48000, 1.1 * 48000).some((v) => Math.abs(v) > 0.05),
    'Built-in whoosh',
  )
  assert.ok(tone(samples, 600, 0.1, 1.9) < 0.01, 'Preview stays out of the mix')
  assert.ok(
    samples.slice(0, 0.45 * 48000).every((v) => Math.abs(v) < 0.01),
    'Silent before playhead',
  )
  // Simulate a JSON backup opened without the WAV in local storage.
  const accent = project.assets.find((a) => a.name === 'accent.wav')
  accent.storageId = crypto.randomUUID()
  await click('Open project')
  await page.locator('dialog input[type=file]').setInputFiles({
    name: 'missing-sound.frameforge.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(project)),
  })
  await page.getByRole('alert').filter({ hasText: 'missing' }).waitFor()
  await idle()
  await click('Dismiss')
  await click('Imported')
  assert.ok(await byName('Preview accent.wav').isDisabled())
  const [relink] = await Promise.all([page.waitForEvent('filechooser'), click('Relink accent.wav')])
  await relink.setFiles(wav)
  await byName('Add accent.wav at playhead').waitFor()
  assert.equal(await page.locator('.audio-clip').count(), 2)
  console.log('SFX picker, preview, drop, search, placement, undo, reload, export and relink passed.')
} finally {
  await browser.close()
}
