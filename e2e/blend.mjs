// Blend modes, compared with their formulas in the preview and in exported files.
import { strict as assert } from 'node:assert'
import { execFileSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { dir } from './fixture.mjs'
import { editorUrl, exportFile, frames, launch } from './helpers.mjs'
mkdirSync(dir, { recursive: true })
const [W, H] = [480, 270]
const make = (name, color) => {
  const file = dir + '/blend-' + name + '.mp4'
  const label = 'setparams=colorspace=bt709:color_primaries=bt709:color_trc=bt709:range=tv'
  execFileSync('ffmpeg', [
    ...'-loglevel error -y -f lavfi -i'.split(' '),
    'color=' + color + ':size=480x270:rate=24:duration=0.5',
    '-vf',
    'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p,' + label,
    ...'-c:v libx264 -crf 4'.split(' '),
    file,
  ])
  return file
}
const files = [make('below', '0xc87850'), make('above', '0x5a96c8')]
const app = await launch()
const { browser, page, byName, idle } = app
const middle = (image) => [...image.subarray((135 * W + 240) * 3, (135 * W + 240) * 3 + 3)]
const soft = (b, s) => {
  const d = b <= 0.25 ? ((16 * b - 12) * b + 4) * b : Math.sqrt(b)
  return s <= 0.5 ? b - (1 - 2 * s) * b * (1 - b) : b + (2 * s - 1) * (d - b)
}
const formulas = {
  normal: (b, s) => s,
  multiply: (b, s) => b * s,
  screen: (b, s) => b + s - b * s,
  overlay: (b, s) => (b <= 0.5 ? 2 * b * s : 1 - 2 * (1 - b) * (1 - s)),
  'soft-light': soft,
  darken: Math.min,
  lighten: Math.max,
  difference: (b, s) => Math.abs(b - s),
}
try {
  const preview = async () => {
    await page.waitForTimeout(150)
    return page.evaluate(() => {
      const c = document.querySelector('.picture canvas')
      return [...c.getContext('2d').getImageData(240, 135, 1, 1).data].slice(0, 3)
    })
  }
  const exported = async () => {
    const file = dir + '/blend.mp4'
    await exportFile(app, 'MP4 · H.264', file)
    return middle(frames(file, W, H)[6])
  }
  await page.goto(editorUrl)
  await idle()
  await page.getByLabel('Import media files').setInputFiles(files)
  await idle()
  await byName('Add to timeline · blend-below.mp4').click()
  await page.keyboard.press('Home')
  const below = await preview()
  // The bottom clip has nothing to blend with, so a mode must not hide it.
  await page.getByLabel('Blend mode').selectOption('multiply')
  assert.deepEqual(await preview(), below)
  await page.getByLabel('Blend mode').selectOption('normal')
  await byName('Add video track').click()
  await page.getByLabel('Import media files').evaluate(() => document.activeElement?.blur())
  await byName('Add to timeline · blend-above.mp4').click()
  // Put the second clip on the upper track at the same time.
  const clip = page.locator('[data-clip]').last(),
    from = await clip.boundingBox(),
    lower = await page.locator('[data-clip]').first().boundingBox(),
    ruler = lower.y
  if (Math.abs(from.y - ruler) < 5) {
    await page.mouse.move(from.x + from.width / 2, from.y + 10)
    await page.mouse.down()
    await page.mouse.move(lower.x + lower.width / 2, from.y - 60, { steps: 8 })
    await page.mouse.up()
  }
  await page.keyboard.press('Home')
  const above = await preview()
  assert.ok(Math.abs(above[2] - 200) < 12 && above[0] < 110, 'The second clip is not on top: ' + above)
  const report = {}
  for (const [mode, formula] of Object.entries(formulas)) {
    await page.getByLabel('Blend mode').selectOption(mode)
    const wanted = below.map((b, i) => Math.round(255 * formula(b / 255, above[i] / 255)))
    const found = [await preview(), await exported()]
    report[mode] = found
    for (const color of found)
      assert.ok(
        color.every((v, i) => Math.abs(v - wanted[i]) <= 5),
        mode + ': ' + JSON.stringify(found) + ', not ' + wanted,
      )
  }
  console.log(JSON.stringify(report))
} finally {
  await browser.close()
}
