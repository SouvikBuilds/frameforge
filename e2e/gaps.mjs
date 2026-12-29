// A gap must be black and silent in the preview and the file, and playback must cross it.
import { strict as assert } from 'node:assert'
import { dir, fixture, generate } from './fixture.mjs'
import { editorUrl, exportFile, frames, launch, pcm, tone } from './helpers.mjs'
generate()
const app = await launch()
const { browser, page, byName, idle } = app
try {
  await page.goto(editorUrl)
  await idle()
  await page.getByLabel('Import video files').setInputFiles(fixture)
  await byName('Add to timeline · fixture.mp4').click()
  // Split at 1 s and 2 s, then lift the middle second.
  await page.keyboard.press('Home')
  for (const _ of [1, 2]) {
    for (let i = 0; i < 24; i++) await page.keyboard.press('ArrowRight')
    await page.keyboard.press('s')
    await page.keyboard.press('Home')
    if (_ === 1) for (let i = 0; i < 24; i++) await page.keyboard.press('ArrowRight')
  }
  assert.equal(await page.locator('[data-clip]').count(), 3)
  const middle = page.locator('[data-clip]').nth(1)
  await middle.focus()
  await page.keyboard.press('Enter')
  await page.keyboard.press('Shift+Delete')
  assert.equal(await page.locator('[data-clip]').count(), 2)
  await page.getByTestId('time').getByText('/ 00:00:04:00').waitFor()

  const file = dir + '/gap.mp4'
  await exportFile(app, 'MP4 · H.264 + AAC', file)
  const output = frames(file, 480, 270)
  assert.equal(output.length, 96)
  output.forEach((frame, i) => {
    const mean = frame.reduce((a, b) => a + b, 0) / frame.length
    if (i >= 24 && i < 48) assert.ok(mean < 1, 'Gap is not black at ' + i + ': ' + mean)
    else assert.ok(mean > 40, 'Missing picture at ' + i)
  })
  const samples = pcm(file)
  assert.ok(tone(samples, 500, 0.2, 0.8) > 0.11)
  const quiet = samples.subarray(1.1 * 48000, 1.9 * 48000).reduce((max, v) => Math.max(max, Math.abs(v)), 0)
  assert.ok(quiet < 0.001, 'Gap is not silent: ' + quiet)
  assert.ok(tone(samples, 500, 2.2, 3.8) > 0.11)

  await page.keyboard.press('Home')
  await byName('Play (Space)').click()
  const seen = await page.evaluate(async () => {
    const ctx = document.querySelector('.picture canvas').getContext('2d'),
      found = [],
      start = performance.now()
    while (performance.now() - start < 7000) {
      await new Promise(requestAnimationFrame)
      const [, , s, f] = document.querySelector('[data-testid=time] b').textContent.split(':').map(Number)
      const { data } = ctx.getImageData(100, 40, 1, 1)
      found.push([s * 24 + f, data[0] + data[1] + data[2] < 10])
      if (s * 24 + f >= 96) break
    }
    return { found, ms: Math.round(performance.now() - start) }
  })
  assert.equal(seen.found.at(-1)[0], 96, 'Playback stopped at ' + seen.found.at(-1)[0])
  for (const [frame, black] of seen.found) {
    if (frame > 26 && frame < 46) assert.ok(black, 'Preview gap shows a picture at ' + frame)
    if ((frame > 2 && frame < 22) || (frame > 52 && frame < 94))
      assert.ok(!black, 'Preview lost the picture at ' + frame)
  }
  console.log({ frames: output.length, gapPeak: quiet, playbackMs: seen.ms })
} finally {
  await browser.close()
}
