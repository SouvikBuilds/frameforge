// Backwards, freeze, gradual speed, noise removal and volume points, measured in exported files.
import { strict as assert } from 'node:assert'
import { execFileSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { dir } from './fixture.mjs'
import { editorUrl, exportFile, frames, launch, pcm, shot, tone } from './helpers.mjs'
mkdirSync(dir, { recursive: true })
const [W, H] = [320, 180]
const steps = dir + '/steps.mp4',
  noisy = dir + '/noisy.wav'
const run = (args, out) => execFileSync('ffmpeg', ['-loglevel', 'error', '-y', ...args, out])
// Every frame is a little brighter. The sound is 500 Hz for a second and then 1000 Hz.
run(
  [
    ...`-f lavfi -i color=black:size=${W}x${H}:rate=24:duration=2`.split(' '),
    '-f',
    'lavfi',
    '-i',
    "aevalsrc='0.3*sin(2*PI*t*if(lt(t,1),500,1000))':s=48000:d=2",
    '-vf',
    "format=yuv420p,geq=lum='40+4*N':cb=128:cr=128",
    ...'-c:v libx264 -crf 8 -g 24 -c:a aac -b:a 192k -shortest'.split(' '),
  ],
  steps,
)
// Noise all the time, and a tone in the second half of every second.
run(
  [
    '-f',
    'lavfi',
    '-i',
    "aevalsrc='0.03*(2*random(0)-1)+if(gt(mod(t,1),0.5),0.3*sin(2*PI*440*t),0)':s=48000:d=4",
  ],
  noisy,
)
const app = await launch()
const { browser, page, byName, idle } = app
const report = {}
const grey = (list) => list.map((f) => f[3 * (90 * W + 160)])
const rms = (s, from, to) => {
  const part = s.slice(from * 48000, to * 48000)
  return Math.sqrt(part.reduce((sum, v) => sum + v * v, 0) / part.length)
}
try {
  const done = () => page.locator('dialog').waitFor({ state: 'detached', timeout: 60000 })
  const make = async (name) => {
    await byName(name).click()
    await byName('Start').click()
    await done()
  }
  const undo = () => page.keyboard.press('ControlOrMeta+z')
  const free = () => page.evaluate(() => document.activeElement?.blur())
  const out = async (name) => {
    const file = dir + '/' + name + '.mp4'
    await exportFile(app, 'MP4 · H.264 + AAC', file)
    return { grey: grey(frames(file, W, H)), sound: pcm(file) }
  }
  await page.goto(editorUrl)
  await idle()
  await page.getByLabel('Import media files').setInputFiles([steps, noisy])
  await idle()
  await byName('Add to timeline · steps.mp4').click()
  const plain = await out('retime-plain')
  assert.equal(plain.grey.length, 48)

  await make('Play backwards')
  const back = await out('retime-back')
  assert.equal(back.grey.length, 48)
  report.back = Math.max(...back.grey.map((v, i) => Math.abs(v - plain.grey[47 - i])))
  assert.ok(report.back <= 3, 'Backwards differs by ' + report.back)
  assert.ok(tone(back.sound, 1000, 0.2, 0.8) > 0.25 && tone(back.sound, 500, 1.2, 1.8) > 0.25)
  assert.ok(tone(back.sound, 500, 0.2, 0.8) < 0.01)
  // The preview shows the same frames.
  const first = await shot(page, 5)
  assert.ok(Math.abs(first[3 * (90 * W + 160)] - plain.grey[42]) <= 6, 'Preview ' + first[3 * (90 * W + 160)])
  await free()
  await undo()

  await shot(page, 12)
  await make('Freeze this frame')
  const still = await out('retime-still')
  assert.equal(still.grey.length, 96)
  const wanted = [...plain.grey.slice(0, 12), ...Array(48).fill(plain.grey[12]), ...plain.grey.slice(12)]
  report.still = Math.max(...still.grey.map((v, i) => Math.abs(v - wanted[i])))
  assert.ok(report.still <= 3, 'Freeze differs by ' + report.still)
  assert.ok(rms(still.sound, 0.7, 2.3) < 0.001, 'The still part is not silent')
  await free()
  await undo()

  await page
    .locator('[data-clip]')
    .first()
    .click({ position: { x: 30, y: 12 } })
  await page.getByLabel('Gradual speed').selectOption('up')
  await byName('Start').click()
  await done()
  const ramp = await out('retime-ramp')
  const { length } = ramp.grey
  // Source frames passed per output frame: about a half at the start and two at the end.
  const pace = (a, b) => (ramp.grey[b] - ramp.grey[a]) / (b - a) / ((plain.grey[47] - plain.grey[0]) / 47)
  report.ramp = { length, start: +pace(0, 10).toFixed(2), end: +pace(length - 9, length - 1).toFixed(2) }
  assert.ok(
    ramp.grey.every((v, i) => !i || v >= ramp.grey[i - 1] - 1),
    'The order changed',
  )
  assert.ok(
    Math.abs(report.ramp.start - 0.5) < 0.15 && Math.abs(report.ramp.end - 2) < 0.35,
    JSON.stringify(report.ramp),
  )
  // The pitch stays. The first second of the source takes longer now.
  assert.ok(tone(ramp.sound, 500, 0.2, 1.1) > 0.2, 'Pitch ' + tone(ramp.sound, 500, 0.2, 1.1))
  await free()
  await undo()

  // Volume from full to silent over one second.
  await page
    .locator('[data-clip]')
    .first()
    .click({ position: { x: 30, y: 12 } })
  await shot(page, 0)
  await byName('Add volume point').click()
  await shot(page, 24)
  const volume = page.getByRole('spinbutton', { name: 'Volume at playhead' })
  await volume.fill('0')
  await volume.press('Enter')
  const faded = await out('retime-volume')
  report.volume = [0.25, 0.5, 0.75].map(
    (t) => +(rms(faded.sound, t - 0.05, t + 0.05) / rms(plain.sound, t - 0.05, t + 0.05)).toFixed(2),
  )
  report.volume.forEach((v, i) => assert.ok(Math.abs(v - (0.75 - i / 4)) < 0.05, 'Volume ' + report.volume))
  assert.ok(rms(faded.sound, 1.2, 1.8) < 0.001)
  await free()
  await undo()
  await undo()

  // Darker over one second, the same in preview and export.
  await page
    .locator('[data-clip]')
    .first()
    .click({ position: { x: 30, y: 12 } })
  await shot(page, 0)
  await byName('Add color point').click()
  await shot(page, 24)
  await page.getByRole('slider', { name: 'Brightness' }).fill('-60')
  const dark = await out('retime-color')
  const drop = [0, 12, 24, 40].map((i) => plain.grey[i] - dark.grey[i])
  const seen = await shot(page, 12)
  report.color = { drop, preview: seen[3 * (90 * W + 160)] - dark.grey[12] }
  assert.ok(Math.abs(drop[0]) <= 2 && drop[1] > 10 && drop[2] > 1.6 * drop[1], JSON.stringify(report.color))
  assert.ok(Math.abs(report.color.preview) <= 6, JSON.stringify(report.color))
  await page.screenshot({ path: dir + '/retime-color-ui.png' })
  await byName('Delete clip (Backspace)').click()

  await page.keyboard.press('Home')
  await byName('Add to timeline · noisy.wav').click()
  const dirty = await out('retime-noisy')
  await make('Remove noise')
  const clean = await out('retime-clean')
  const change = (a, b) => 20 * Math.log10(rms(clean.sound, a, b) / rms(dirty.sound, a, b))
  report.noise = { quiet: +change(2.15, 2.4).toFixed(1), tone: +change(2.65, 2.9).toFixed(1) }
  assert.ok(report.noise.quiet < -12 && Math.abs(report.noise.tone) < 1, JSON.stringify(report.noise))
  await page.screenshot({ path: dir + '/retime-ui.png' })
  console.log(JSON.stringify(report))
} finally {
  await browser.close()
}
