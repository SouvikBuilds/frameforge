// Real background removal with the real model, on a public domain NASA portrait of an astronaut.
import { strict as assert } from 'node:assert'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { dir } from './fixture.mjs'
import { serveModels } from './models.mjs'
import { editorUrl, exportFile, frames, labelled, launch, shot, stored } from './helpers.mjs'
const [W, H] = [480, 270]
const folder = dir + '/portrait',
  photo = folder + '/astronaut.png',
  clip = folder + '/portrait.mp4'
mkdirSync(folder, { recursive: true })
if (!existsSync(photo)) {
  const url = 'https://raw.githubusercontent.com/scikit-image/scikit-image/v0.22.0/skimage/data/astronaut.png'
  writeFileSync(photo, Buffer.from(await (await fetch(url)).arrayBuffer()))
}
execFileSync('ffmpeg', [
  ...'-loglevel error -y -loop 1 -framerate 24 -t 1.5 -i'.split(' '),
  photo,
  ...'-f lavfi -i sine=frequency=700:duration=1.5 -vf'.split(' '),
  "crop=480:270:x='16+6*sin(n/8)':y=0," + labelled,
  ...'-c:v libx264 -crf 8 -c:a aac -shortest'.split(' '),
  clip,
])
const app = await launch()
const { browser, page, byName, idle } = app
page.on('console', (m) => m.type() === 'error' && console.log('console', m.text().slice(0, 300)))
let models
try {
  models = await serveModels(page)
  await page.goto(editorUrl)
  await idle()
  await page.getByLabel('Import media files').setInputFiles(clip)
  await idle()
  assert.equal(models.seen.count, 0)
  await byName('Add to timeline · portrait.mp4').click()
  const before = await shot(page, 12)
  await byName('Remove background').click()
  assert.equal(models.seen.count, 0, 'Downloaded before the user agreed')
  const began = Date.now()
  await byName('Start').click()
  await page.locator('dialog').waitFor({ state: 'detached', timeout: 90000 })
  const seconds = (Date.now() - began) / 1000
  const p = await stored(app)
  const made = p.assets.at(-1)
  assert.ok(made.name.includes('no background') && made.audio)
  await exportFile(app, 'MP4 · H.264 + AAC', dir + '/background.mp4')
  const list = frames(dir + '/background.mp4', W, H)
  assert.equal(list.length, 36)
  const report = { seconds: +seconds.toFixed(1), files: models.seen.count }
  const preview = await shot(page, 12)
  await page.screenshot({ path: dir + '/background-ui.png' })
  // Hair and face down to the mouth must stay, without holes. Everything beside and above it must go, without a halo.
  const head = (x, y) => ((x - 211) / 50) ** 2 + ((y - 100) / 72) ** 2 < 1 && y < 128
  const outside = (x, y) => y > 4 && y < 130 && ((x > 4 && x < 125) || (x > 296 && x < 476))
  for (const [kind, image] of Object.entries({ preview, file: list[12] })) {
    const wrong = { holes: 0, left: 0 }
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const i = 3 * (y * W + x)
        const change = Math.max(...[0, 1, 2].map((c) => Math.abs(image[i + c] - before[i + c])))
        if (head(x, y) && change > 40) wrong.holes++
        if (outside(x, y) && Math.max(image[i], image[i + 1], image[i + 2]) > 40) wrong.left++
      }
    report[kind] = wrong
  }
  console.log(JSON.stringify(report))
  for (const kind of ['preview', 'file']) {
    assert.ok(report[kind].holes < 30, kind + ': holes in the person')
    assert.ok(report[kind].left < 60, kind + ': background is left')
  }
} finally {
  models?.close()
  await browser.close()
}
