// Keyframes, transitions and blend modes, measured in preview and in exported files.
import { strict as assert } from 'node:assert'
import { execFileSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { dir } from './fixture.mjs'
import { drawn, editorUrl, exportFile, frames, launch } from './helpers.mjs'
mkdirSync(dir, { recursive: true })
const [W, H] = [480, 270]
const make = (name, color, extra = '') => {
  const file = dir + '/keys-' + name + '.mp4'
  execFileSync('ffmpeg', [
    ...'-loglevel error -y -f lavfi -i'.split(' '),
    'color=' + color + ':size=480x270:rate=24:duration=2',
    '-vf',
    // Browsers guess the colors of small files without these labels.
    extra +
      'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p,setparams=colorspace=bt709:color_primaries=bt709:color_trc=bt709:range=tv',
    ...'-c:v libx264 -crf 4'.split(' '),
    file,
  ])
  return file
}
const red = make('red', '0xc83232'),
  blue = make('blue', '0x3250c8'),
  box = make('box', '0x202020', 'drawbox=200:115:80:40:white:fill,')
const app = await launch()
const { browser, page, byName, idle } = app
const at = (image, x, y = 135) => [...image.subarray((y * W + x) * 3, (y * W + x) * 3 + 3)]
const close = (color, wanted, limit = 12) => color.every((v, i) => Math.abs(v - wanted[i]) <= limit)
/** Left edge, width and height of the bright area. */
function bright(image) {
  let [x0, x1, y0, y1] = [W, -1, H, -1]
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++)
      if (Math.min(...at(image, x, y)) > 140) {
        x0 = Math.min(x0, x)
        x1 = Math.max(x1, x)
        y0 = Math.min(y0, y)
        y1 = Math.max(y1, y)
      }
  return { x: x0, width: x1 - x0 + 1, height: y1 - y0 + 1 }
}
try {
  const shot = async (frame) => {
    // Shortcuts are off while a field has the focus.
    await page.evaluate(() => document.activeElement?.blur())
    await page.keyboard.press('Home')
    for (let i = 0; i < frame; i++) await page.keyboard.press('ArrowRight')
    await drawn(page)
    return Buffer.from(
      await page.evaluate(() => {
        const c = document.querySelector('.picture canvas')
        const { data } = c.getContext('2d').getImageData(0, 0, c.width, c.height)
        return Array.from(data).filter((_, i) => i % 4 !== 3)
      }),
    )
  }
  const exported = async (name) => {
    const file = dir + '/keys-' + name + '.mp4'
    await exportFile(app, 'MP4 · H.264', file)
    return frames(file, W, H)
  }
  const number = async (label, value) => {
    const field = page.getByRole('spinbutton', { name: label, exact: true })
    await field.fill(String(value))
    await field.press('Enter')
    await field.blur()
  }
  const choose = (label, value) => page.getByLabel(label, { exact: true }).selectOption(value)
  const report = {}

  // Keyframes. The box moves 96 pixels to the right over 24 frames, then waits, then turns upright.
  await page.goto(editorUrl)
  await idle()
  await page.getByLabel('Import media files').setInputFiles([box, red, blue])
  await idle()
  await byName('Add to timeline · keys-box.mp4').click()
  await shot(0)
  await choose('Movement', 'keys')
  assert.equal(await page.locator('.key').count(), 1)
  await choose('Speed to next', 'linear')
  await shot(24)
  await number('Key offset X', 96)
  assert.equal(await page.locator('.key').count(), 2)
  await shot(36)
  await number('Key rotation', 90)
  assert.equal(await page.locator('.key').count(), 3)
  await choose('Speed to next', 'hold')
  await page.screenshot({ path: dir + '/keyframes-ui.png' })
  const keyed = await exported('keyed')

  // The graph: a drag moves the second keyframe up by a third of the scale, and one undo brings it back.
  await choose('Graph', 'x')
  const point = page.locator('.graph').last().locator('circle').nth(1)
  const label = () => point.getAttribute('aria-label')
  const start = await label()
  await point.scrollIntoViewIfNeeded()
  const spot = await point.boundingBox()
  await page.mouse.move(spot.x + spot.width / 2, spot.y + spot.height / 2)
  await page.mouse.down()
  await page.mouse.move(spot.x + spot.width / 2 + 15, spot.y + 25, { steps: 4 })
  await page.mouse.move(spot.x + spot.width / 2 + 30, spot.y + 40, { steps: 4 })
  await page.mouse.up()
  const moved = await label()
  report.graph = [start, moved]
  const read = (text) => text.match(/-?[\d.]+(?= s|%)/g).map(Number)
  assert.ok(
    read(moved)[0] > read(start)[0] + 0.1 && read(moved)[1] < read(start)[1] - 3,
    start + ' to ' + moved,
  )
  await page.screenshot({ path: dir + '/graph-ui.png' })
  await point.press('ArrowLeft')
  assert.ok(read(await label())[0] < read(moved)[0], 'The arrow key did not move the point')
  await page.evaluate(() => document.activeElement?.blur())
  await page.keyboard.press('ControlOrMeta+z')
  await page.keyboard.press('ControlOrMeta+z')
  assert.equal(await label(), start)
  report.keys = []
  for (const [frame, x, width] of [
    [0, 200, 80],
    [12, 248, 80],
    [24, 296, 80],
    [36, 316, 40],
    [47, 316, 40],
  ]) {
    const found = [bright(await shot(frame)), bright(keyed[frame])]
    for (const f of found)
      assert.ok(
        Math.abs(f.x - x) <= 2 && Math.abs(f.width - width) <= 3,
        frame + ': ' + JSON.stringify(f) + ', not ' + x + ', ' + width,
      )
    report.keys.push(found.map((f) => f.x))
  }
  await shot(30)
  await byName('Previous keyframe').click()
  await byName('Delete keyframe').click()
  assert.equal(await page.locator('.key').count(), 2)
  await byName('Undo (⌘/Ctrl Z)').click()
  assert.equal(await page.locator('.key').count(), 3)
  await choose('Movement', '')
  assert.equal(await page.locator('.key').count(), 0)
  await byName('Undo (⌘/Ctrl Z)').click()
  await byName('Save project (⌘/Ctrl S)').click()
  await page.getByText('Saved locally').waitFor({ state: 'attached' })
  await page.reload()
  await idle()
  assert.equal(await page.locator('.key').count(), 3)
  await page
    .locator('[data-clip]')
    .first()
    .click({ position: { x: 20, y: 12 } })
  await byName('Delete clip (Backspace)').click()

  // Transitions from red to blue, one second long.
  await byName('Add to timeline · keys-red.mp4').click()
  await byName('Add to timeline · keys-blue.mp4').click()
  await byName('Add cross-dissolve').click()
  const plain = await exported('dissolve')
  // Frame of the middle of the transition.
  const middle = plain.length / 2
  const [R, B] = [at(plain[2], 240), at(plain.at(-3), 240)]
  const same = (color) => (image, x) => close(at(image, x), color)
  const isRed = same(R),
    isBlue = same(B)
  const rules = {
    dissolve: (f) =>
      close(
        at(f[middle], 240),
        R.map((v, i) => (v + B[i]) / 2),
      ),
    black: (f) => Math.max(...at(f[middle], 240)) < 16,
    white: (f) => Math.min(...at(f[middle], 240)) > 238,
    wipe: (f) => isBlue(f[middle], 220) && isRed(f[middle], 260) && isRed(f[middle - 6], 140),
    push: (f) => isRed(f[middle], 220) && isBlue(f[middle], 260) && isBlue(f[middle + 6], 140),
    circle: (f) => isBlue(f[middle], 240) && isRed(f[middle], 40) && isRed(f[middle], 440),
    zoom: (f) =>
      close(
        at(f[middle], 240),
        R.map((v, i) => (v + B[i]) / 2),
      ),
  }
  report.transitions = {}
  for (const [kind, rule] of Object.entries(rules)) {
    await choose('Transition', kind)
    const file = await exported(kind)
    assert.equal(file.length, plain.length)
    const preview = []
    for (const n of [middle - 6, middle, middle + 6]) preview[n] = await shot(n)
    report.transitions[kind] = [at(preview[middle], 240), at(file[middle], 240)]
    assert.ok(rule(preview), kind + ' in preview: ' + report.transitions[kind])
    assert.ok(rule(file), kind + ' in file: ' + report.transitions[kind])
    assert.ok(isRed(file[2], 240) && isBlue(file.at(-3), 240), kind + ' changes the clips themselves')
  }
  console.log(JSON.stringify(report))
} finally {
  await browser.close()
}
