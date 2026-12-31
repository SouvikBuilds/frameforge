// A monotonic gray ramp makes it possible to check velocity, grading and the plugin in one output.
import { strict as assert } from 'node:assert'
import { execFileSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { dir } from './fixture.mjs'
import { drawn, editorUrl, exportFile, frames, launch, pcm, stored, tone } from './helpers.mjs'

mkdirSync(dir, { recursive: true })
const source = dir + '/precision-source.mp4'
execFileSync('ffmpeg', [
  ...'-v error -y -f lavfi -i color=black:size=320x180:rate=24:duration=2 -f lavfi -i'.split(' '),
  "aevalsrc='0.3*sin(2*PI*t*if(lt(t,1),500,1000))':s=48000:d=2",
  '-vf',
  "format=yuv420p,geq=lum='40+4*N':cb=128:cr=128",
  ...'-c:v libx264 -crf 8 -c:a aac -b:a 192k -shortest'.split(' '),
  source,
])
const app = await launch()
const { browser, page, idle, byName } = app
const field = (name) => page.getByLabel(name, { exact: true })
const click = (name) => byName(name).click()
const number = async (name, n) => {
  await field(name).fill(String(n))
  await field(name).press('Enter')
}
const pixel = async () => {
  await drawn(page)
  return page
    .locator('.picture canvas')
    .evaluate((c) => Array.from(c.getContext('2d').getImageData(100, 80, 1, 1).data).slice(0, 3))
}
try {
  await page.goto(editorUrl)
  await idle()
  await field('Import media files').setInputFiles(source)
  await click('Add to timeline · precision-source.mp4')
  const orig = await pixel()
  const brightness = field('Brightness')
  await brightness.scrollIntoViewIfNeeded()
  const slider = await brightness.boundingBox()
  const start = Math.round(slider.x + slider.width / 2)
  const row = Math.round(slider.y + slider.height / 2)
  await page.mouse.move(start, row)
  await page.keyboard.down('Shift')
  await page.mouse.down()
  await page.mouse.move(start + 4, row)
  assert.equal(await field('Brightness value').inputValue(), '0.25')
  await page.mouse.move(start + 8, row)
  await page.mouse.up()
  await page.keyboard.up('Shift')
  await page.mouse.move(start, row)
  assert.equal(await field('Brightness value').inputValue(), '0.5')
  await number('Brightness value', 0.25)
  await field('Contrast').press('ArrowRight')
  await field('Contrast').press('ArrowRight')
  assert.equal(await field('Contrast value').inputValue(), '0.5')
  assert.equal(await field('Brightness').inputValue(), '0.25')
  await number('Exposure (EV) value', 1)
  const exposed = await pixel()
  assert.ok(exposed[0] > orig[0] + 6)
  await click('Reset color')
  await click('Color')
  assert.equal(await page.locator('.swatch-row').count(), 21)
  await click('Create palette')
  await click('From preview')
  assert.equal(await field('Palette color 1').inputValue(), await field('Palette color 5').inputValue())
  await field('Palette color 1').fill('#ff0000')
  await click('Save palette')
  await click('Palette 1')
  assert.ok((await pixel())[0] > 100)
  await click('Remove palette Palette 1')
  assert.ok((await pixel())[0] > 100)
  await click('Clear color style')
  await click('Effects')
  await click('Filters')
  await click('Window light')
  assert.equal(await field('Highlights').inputValue(), '-40')
  await click('Reset color')
  await click('Plugins')
  const [download] = await Promise.all([page.waitForEvent('download'), click('Free starter pack')])
  const file = dir + '/sample.ffpack.json'
  await download.saveAs(file)
  await byName('Import pack').waitFor()
  await field('Import effect pack').setInputFiles(file)
  await click('Paper relief')
  assert.ok((await pixel())[0] > 100)
  await click('Negative')
  assert.ok(Math.abs((await pixel())[0] + orig[0] - 255) < 5)
  await number('Brightness value', 0.25)
  await number('Contrast value', 0.5)
  await click('Velocity graph')
  await click('Add point')
  const dots = page.locator('.velocity circle')
  assert.equal(await dots.count(), 4)
  await click('Delete velocity point')
  const middle = dots.nth(1)
  await middle.scrollIntoViewIfNeeded()
  const [x, y, dx, dy] = await middle.evaluate((dot) => {
    const transform = dot.getScreenCTM()
    const p = new DOMPoint(dot.cx.baseVal.value, dot.cy.baseVal.value).matrixTransform(transform)
    // Move 15% of the time axis to the right and one octave down to 0.5×.
    return [p.x, p.y, 0.15 * 228 * transform.a, 30 * transform.d]
  })
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + dx, y + dy, { steps: 4 })
  await page.mouse.up()
  await page.mouse.move(x, y)
  assert.ok(Math.abs(Number(await field('Point speed').inputValue()) - 0.5) < 0.03)
  assert.ok(Math.abs(Number(await field('Source position').inputValue()) - 65) < 1)
  assert.equal(await dots.count(), 3)
  assert.equal(await dots.first().getAttribute('aria-label'), 'Velocity point 1, 0%, 1×')
  assert.equal(await dots.last().getAttribute('aria-label'), 'Velocity point 3, 100%, 1×')
  await number('Source position', 50)
  await number('Point speed', 0.25)
  await field('Velocity interpolation').selectOption('linear')
  for (const action of ['Apply velocity', 'Update velocity']) {
    if (action === 'Update velocity') await number('Point speed', 0.5)
    await click(action)
    await click('Start')
    await page.locator('dialog').waitFor({ state: 'detached', timeout: 60000 })
  }
  const project = await stored(app)
  assert.equal(project.assets.at(-1).ramp.sourceId, project.assets[0].id)
  await page.reload()
  await idle()
  await page.locator('[data-clip]').press('Enter')
  assert.equal(await field('Point speed').inputValue(), '0.5')
  await click('Effects')
  await click('Plugins')
  await click('Uninstall Studio essentials')
  const first = await pixel()
  assert.ok(first[0] > 220)
  const out = dir + '/precision.mp4'
  await exportFile(app, 'MP4 · H.264 + AAC', out)
  const pictures = frames(out, 320, 180)
  assert.equal(pictures.length, 67)
  assert.ok(Math.abs(pictures[0][0] - first[0]) < 5)
  assert.ok(pictures[0][0] - pictures[12][0] > pictures[27][0] - pictures[39][0] + 8)
  const audio = pcm(out)
  assert.ok(tone(audio, 500, 0.1, 1.2) > 0.25 && tone(audio, 1000, 1.55, 2.6) > 0.25)
} finally {
  await browser.close()
}
