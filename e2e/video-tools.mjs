// Steadying, following an object, light copies and custom shortcuts.
import { strict as assert } from 'node:assert'
import { execFileSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { dir } from './fixture.mjs'
import { editorUrl, exportFile, frames, launch, shot, stored } from './helpers.mjs'
mkdirSync(dir, { recursive: true })
const [W, H] = [480, 270]
const shaky = dir + '/shaky.mp4',
  moving = dir + '/moving.mp4'
const run = (args, out) => execFileSync('ffmpeg', ['-loglevel', 'error', '-y', ...args, out])
const still = dir + '/detail.png'
run(
  '-f lavfi -i mandelbrot=size=640x360:start_scale=0.02:end_scale=0.02:rate=1 -frames:v 1'.split(' '),
  still,
)
// A camera that shakes by up to 6 pixels, and a detailed square that moves 192 pixels to the right in 2 s.
run(
  [
    '-loop',
    '1',
    '-framerate',
    '24',
    '-t',
    '2',
    '-i',
    still,
    '-f',
    'lavfi',
    '-i',
    'sine=frequency=700:duration=2',
    '-vf',
    "crop=480:270:x='80+4*sin(n*2.1)+2*sin(n*0.9)':y='45+3*sin(n*1.7)',format=yuv420p",
    ...'-c:v libx264 -crf 10 -c:a aac -shortest'.split(' '),
  ],
  shaky,
)
run(
  [
    '-f',
    'lavfi',
    '-i',
    'color=0x405060:size=480x270:rate=24:duration=2',
    '-f',
    'lavfi',
    '-i',
    'testsrc=size=60x60:rate=1:duration=1',
    '-filter_complex',
    "[1]trim=end_frame=1,loop=-1:1,setpts=N/24/TB[b];[0][b]overlay=x='60+96*t':y='100+20*t':shortest=1,format=yuv420p",
    '-t',
    '2',
    ...'-c:v libx264 -crf 10'.split(' '),
  ],
  moving,
)
const app = await launch()
const { browser, page, byName, idle } = app
const report = {}
/** Average change between frames that follow each other, away from the edges. */
const shake = (list) => {
  let sum = 0,
    n = 0
  for (let f = 13; f < 36; f++)
    for (let y = 40; y < H - 40; y += 3)
      for (let x = 40; x < W - 40; x += 3) {
        sum += Math.abs(list[f][3 * (y * W + x)] - list[f - 1][3 * (y * W + x)])
        n++
      }
  return sum / n
}
try {
  const done = () => page.locator('dialog').waitFor({ state: 'detached', timeout: 60000 })
  await page.goto(editorUrl)
  await idle()
  await page.getByLabel('Import media files').setInputFiles([shaky, moving])
  await idle()
  await byName('Add to timeline · shaky.mp4').click()
  const picture = async (name, format = 'MP4 · H.264 + AAC') => {
    await exportFile(app, format, dir + '/' + name + '.mp4')
    return frames(dir + '/' + name + '.mp4', W, H)
  }
  const before = shake(await picture('shaky-out'))

  await byName('Steady the shot').click()
  await byName('Start').click()
  await done()
  const steady = await picture('steady-out')
  assert.equal(steady.length, 48)
  report.shake = [before, shake(steady)].map((n) => +n.toFixed(2))
  assert.ok(report.shake[1] < 0.45 * report.shake[0], 'Shake ' + report.shake)
  assert.ok((await page.getByTestId('time').textContent()).includes('00:00:02:00'))

  // The light copy changes the preview a little and the export not at all.
  const full = await shot(page, 20)
  await byName('Make a light copy').click()
  await byName('Start').click()
  await done()
  await byName('Delete light copy').waitFor()
  const light = await shot(page, 20)
  report.light = +(light.reduce((sum, v, i) => sum + Math.abs(v - full[i]), 0) / full.length).toFixed(2)
  assert.ok(report.light < 6, 'The light copy differs by ' + report.light)
  assert.equal(shake(await picture('light-out')), shake(steady))
  await page.reload()
  await idle()
  await page
    .locator('[data-clip]')
    .first()
    .click({ position: { x: 30, y: 12 } })
  await byName('Delete light copy').click()
  await byName('Make a light copy').waitFor()
  await byName('Delete clip (Backspace)').click()

  // A title that follows the square.
  await byName('Add to timeline · moving.mp4').click()
  await page.keyboard.press('Home')
  await byName('Add title at playhead (T)').click()
  const number = async (label, value) => {
    const field = page.getByRole('spinbutton', { name: label, exact: true })
    await field.fill(String(value))
    await field.press('Enter')
    await field.blur()
  }
  await number('Duration', 2)
  await byName('Follow an object').click()
  const box = await byName('Click the object to follow').boundingBox()
  await page.waitForTimeout(300)
  await page.mouse.click(box.x + (box.width * 90) / W, box.y + (box.height * 130) / H)
  await done()
  const p = await stored(app)
  const { keys } = p.sequence.tracks.find((t) => t.type === 'title').clips[0].motion
  const errors = keys.map((k) => {
    const seconds = k.at / 1e6
    return Math.hypot(k.x * W - 96 * seconds, k.y * H - 20 * seconds)
  })
  report.follow = { keys: keys.length, worst: +Math.max(...errors).toFixed(2) }
  assert.ok(keys.length >= 47 && report.follow.worst < 3, JSON.stringify(report.follow))
  await page.screenshot({ path: dir + '/video-tools-ui.png' })

  // Command search and a custom shortcut that survives a reload.
  const count = () => page.locator('.title-clip').count()
  await page.evaluate(() => document.activeElement?.blur())
  await page.keyboard.press('ControlOrMeta+k')
  await page.getByLabel('Search commands').fill('shortcut')
  await page.keyboard.press('Enter')
  await byName('Change shortcut · Add title at playhead').click()
  await page.keyboard.press('s')
  assert.ok((await page.locator('dialog [role=alert]').textContent()).includes('already'))
  await byName('Change shortcut · Add title at playhead').click()
  await page.keyboard.press('q')
  await byName('Close').click()
  await page.reload()
  await idle()
  const titles = await count()
  await page.keyboard.press('t')
  assert.equal(await count(), titles)
  await page.keyboard.press('q')
  assert.equal(await count(), titles + 1)
  console.log(JSON.stringify(report))
} finally {
  await browser.close()
}
