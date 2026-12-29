// Two overlapping sources through the real UI, compared with the decoded export.
import { strict as assert } from 'node:assert'
import { execFileSync } from 'node:child_process'
import { dir, fixture, generate } from './fixture.mjs'
import { editorUrl, exportFile, frames, launch, pcm, probe, tone } from './helpers.mjs'

const W = 480,
  H = 270,
  overlay = dir + '/overlay.mp4'
generate()
// 320 × 240 at 30 fps. Red for one second, then blue, with a 1200 Hz tone at 48 kHz.
execFileSync(
  'ffmpeg',
  (
    '-loglevel error -y ' +
    '-f lavfi -i color=red:size=320x240:rate=30:duration=1 ' +
    '-f lavfi -i color=blue:size=320x240:rate=30:duration=1 ' +
    '-f lavfi -i sine=frequency=1200:sample_rate=48000:duration=2 ' +
    '-filter_complex [0][1]concat=n=2,scale=out_color_matrix=bt709,format=yuv420p[v] ' +
    '-map [v] -map 2 -c:v libx264 -colorspace bt709 -color_primaries bt709 -color_trc bt709 -c:a aac'
  )
    .split(' ')
    .concat(overlay),
)
// The shared fixture has no color tags. Chrome reads it as BT.709, so FFmpeg must do the same here.
const source = frames(fixture, W, H, 'scale=in_color_matrix=bt709')

const pixel = (frame, x, y) => [...frame.subarray((y * W + x) * 3, (y * W + x) * 3 + 3)]
// Averages 5 × 5 pixels, because sharp edges in the pattern shift under lossy compression.
function patch(frame, x, y) {
  const sum = [0, 0, 0]
  for (let dy = -2; dy <= 2; dy++)
    for (let dx = -2; dx <= 2; dx++) pixel(frame, x + dx, y + dy).forEach((v, i) => (sum[i] += v / 25))
  return sum.map(Math.round)
}
const near = (a, b, tolerance, what) =>
  assert.ok(
    a.every((v, i) => Math.abs(v - b[i]) <= tolerance),
    what + ': ' + a + ' is not near ' + b,
  )
const red = [254, 0, 0],
  blue = [0, 0, 254]
/** Mean difference left of the overlay box, which starts at x = 288. */
function outside(a, b) {
  let sum = 0,
    n = 0
  for (let y = 0; y < H; y += 3)
    for (let x = 0; x < 280; x += 3, n++) sum += Math.abs(a[(y * W + x) * 3 + 1] - b[(y * W + x) * 3 + 1])
  return sum / n
}
/** Overlay from 1 s to 3 s, centred at 360, 195 and 144 × 108 pixels large. */
function checkPicture(file, { hidden = false } = {}) {
  const output = frames(file, W, H)
  assert.equal(output.length, 96)
  output.forEach((frame, i) => {
    const base = source.map((s) => outside(frame, s))
    assert.equal(base.indexOf(Math.min(...base)), i, 'Wrong base frame at ' + i)
    const inside = i >= 24 && i < 72 && !hidden
    if (inside) near(pixel(frame, 360, 195), i < 48 ? red : blue, 12, 'overlay centre at frame ' + i)
    // Just inside and outside each edge of the box.
    for (const [x, y, covered] of [
      [292, 195, true],
      [283, 195, false],
      [428, 195, true],
      [437, 195, false],
      [360, 145, true],
      [360, 136, false],
      [360, 245, true],
      [360, 254, false],
    ]) {
      const expected = inside && covered ? (i < 48 ? red : blue) : patch(source[i], x, y)
      near(patch(frame, x, y), expected, 30, 'pixel ' + x + ',' + y + ' at frame ' + i)
    }
  })
  return output
}
function checkSound(file, gain) {
  const samples = pcm(file)
  const level = (hz) => [
    tone(samples, hz, 0.2, 0.8),
    tone(samples, hz, 1.2, 2.8),
    tone(samples, hz, 3.2, 3.8),
  ]
  const base = level(500),
    top = level(1200)
  // FFmpeg's sine source has an amplitude of 1/8. Double inclusion would read 1/4.
  for (const v of base) assert.ok(Math.abs(v - 0.125) < 0.012, 'base tone ' + base)
  assert.ok(Math.abs(top[1] - 0.125 * gain) < 0.012, 'overlay tone ' + top)
  assert.ok(top[0] < 0.004 && top[2] < 0.004, 'overlay sound outside its clip ' + top)
  return { base: base.map((v) => +v.toFixed(4)), overlay: top.map((v) => +v.toFixed(4)) }
}

const app = await launch()
const { browser, page, byName, idle } = app
try {
  const lane = (n) => page.locator('.lane').nth(n)
  const clipsOn = (n) => lane(n).locator('[data-clip]').count()
  const setNumber = async (label, value) => {
    const field = page.getByRole('spinbutton', { name: label, exact: true })
    await field.fill(String(value))
    await field.press('Enter')
  }
  /** Preview pixels at an output frame. */
  const preview = async (frame) => {
    await page.keyboard.press('Home')
    for (let i = 0; i < frame; i++) await page.keyboard.press('ArrowRight')
    await page.waitForTimeout(250)
    return Buffer.from(
      await page.evaluate(() => {
        const c = document.querySelector('.picture canvas')
        const { data } = c.getContext('2d').getImageData(0, 0, c.width, c.height)
        return Array.from(data).filter((_, i) => i % 4 !== 3)
      }),
    )
  }
  /**
   * The nearest exported frame must be the same frame. Absolute colour differs slightly, because the
   * video element and WebCodecs convert colour separately, so the mean difference is only bounded.
   */
  const parity = async (output) => {
    const differences = []
    for (const i of [0, 23, 24, 47, 48, 71, 72, 95]) {
      const shown = await preview(i)
      const mean = (frame) => shown.reduce((sum, v, n) => sum + Math.abs(v - frame[n]), 0) / shown.length
      const all = output.map((frame, n) => (Math.abs(n - i) < 5 ? mean(frame) : Infinity))
      assert.equal(all.indexOf(Math.min(...all)), i, 'Preview shows another frame at ' + i + ': ' + all[i])
      assert.ok(all[i] < 12, 'Preview differs from export at frame ' + i + ' by ' + all[i])
      const colour = i < 24 || i >= 72 ? null : i < 48 ? red : blue
      if (colour) near(pixel(shown, 360, 195), colour, 30, 'preview overlay at ' + i)
      differences.push(+all[i].toFixed(2))
    }
    return differences
  }

  await page.goto(editorUrl)
  await idle()
  await byName('New project').click()
  await byName('Create project').click()
  await page.getByRole('dialog').waitFor({ state: 'hidden' })
  await idle()
  await page.getByLabel('Import media files').setInputFiles([fixture, overlay])
  await byName('Add to timeline · fixture.mp4').click()
  await byName('Add video track').click()
  await byName('Add to timeline · overlay.mp4').click()
  assert.deepEqual([await clipsOn(0), await clipsOn(1)], [0, 2])

  // Put the playhead at 1 s, then drag the overlay up. It must snap to the playhead.
  await page.keyboard.press('Home')
  for (let i = 0; i < 24; i++) await page.keyboard.press('ArrowRight')
  const box = await lane(1).locator('[data-clip]').nth(1).boundingBox()
  const pps = box.width / 2,
    up = await lane(0).boundingBox()
  const x = box.x + box.width / 2,
    y = box.y + box.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  // Pressing a clip seeks to the pointer, so the snap point here is the drop near 1 s on the frame grid.
  await page.mouse.move(x - 2 * pps, up.y + up.height / 2, { steps: 6 })
  await page.mouse.move(x - 3 * pps, up.y + up.height / 2, { steps: 6 })
  await page.mouse.up()
  assert.deepEqual([await clipsOn(0), await clipsOn(1)], [1, 1])
  await page.getByText('00:00:01:00').waitFor()

  // One undo returns the clip to the first track and one redo moves it again.
  await byName('Undo (⌘/Ctrl Z)').click()
  assert.deepEqual([await clipsOn(0), await clipsOn(1)], [0, 2])
  await byName('Redo (⌘/Ctrl Shift Z)').click()
  assert.deepEqual([await clipsOn(0), await clipsOn(1)], [1, 1])

  await lane(0).locator('[data-clip]').click()
  await setNumber('Scale', 40)
  await setNumber('Position X', 120)
  await setNumber('Position Y', 60)

  // A paused edit repaints without a seek. The playhead sits inside the overlay here.
  await page.keyboard.press('Home')
  for (let i = 0; i < 30; i++) await page.keyboard.press('ArrowRight')
  await page.waitForTimeout(250)
  await setNumber('Opacity', 0)
  await page.waitForTimeout(250)
  const probePreview = () =>
    page.evaluate(() => [
      ...document.querySelector('.picture canvas').getContext('2d').getImageData(360, 195, 1, 1).data,
    ])
  const [, g, b] = await probePreview()
  assert.ok(g + b > 60, 'A transparent overlay must reveal the base layer')
  await byName('Undo (⌘/Ctrl Z)').click()
  await page.waitForTimeout(250)
  near((await probePreview()).slice(0, 3), red, 30, 'overlay after undo')

  // A locked track rejects a delete, and its fields are disabled.
  await byName('Lock Video 2').click()
  await page.keyboard.press('Delete')
  assert.equal(await clipsOn(0), 1)
  assert.ok(await page.getByRole('spinbutton', { name: 'Scale', exact: true }).isDisabled())
  await byName('Unlock Video 2').click()

  const mp4 = dir + '/multitrack.mp4',
    webm = dir + '/multitrack.webm'
  await exportFile(app, 'MP4 · H.264 + AAC', mp4)
  const picture = checkPicture(mp4)
  const sound = checkSound(mp4, 1)
  const before = await parity(picture)

  await byName('Save project (⌘/Ctrl S)').click()
  await page.getByText('Saved locally').waitFor({ state: 'attached' })
  await page.reload()
  await idle()
  await lane(0).locator('[data-clip]').waitFor()
  const after = await parity(picture)

  // Real-time playback across both overlay edges, checked against the clock.
  await page.keyboard.press('Home')
  await byName('Play (Space)').click()
  const seen = await page.evaluate(async () => {
    const c = document.querySelector('.picture canvas'),
      ctx = c.getContext('2d'),
      found = []
    const start = performance.now()
    while (performance.now() - start < 6000) {
      await new Promise(requestAnimationFrame)
      const [, , s, f] = document.querySelector('[data-testid=time] b').textContent.split(':').map(Number)
      const [r, , b] = ctx.getImageData(360, 195, 1, 1).data
      found.push([s * 24 + f, r > 220 && b < 40 ? 'red' : b > 220 && r < 40 ? 'blue' : 'base'])
      if (s * 24 + f >= 96) break
    }
    return { found, ms: performance.now() - start }
  })
  assert.equal(seen.found.at(-1)[0], 96, 'Playback did not reach the end')
  for (const [from, to, colour] of [
    [28, 44, 'red'],
    [52, 68, 'blue'],
  ]) {
    const inside = seen.found.filter(([f]) => f >= from && f <= to)
    assert.ok(inside.length > 5 && inside.every(([, c]) => c === colour), colour + ' layer in playback')
  }

  // Half gain on the overlay, plus the second container.
  await page
    .locator('.lane')
    .nth(1)
    .click({ position: { x: 1000, y: 5 } })
  await setNumber('Video 2 gain', 50)
  await exportFile(app, 'WebM · VP9 + OPUS', webm)
  checkPicture(webm)
  const half = checkSound(webm, 0.5)

  // Hiding removes the picture and keeps the sound. Solo and mute follow the same rules in the file.
  await byName('Hide Video 2').click()
  const hidden = dir + '/multitrack-hidden.mp4'
  await exportFile(app, 'MP4 · H.264 + AAC', hidden)
  checkPicture(hidden, { hidden: true })
  checkSound(hidden, 0.5)
  await byName('Show Video 2').click()
  await byName('Solo Video 2').click()
  // Half opacity mixes red with the frame below.
  await lane(0).locator('[data-clip]').click()
  await setNumber('Opacity', 50)
  const solo = dir + '/multitrack-solo.mp4'
  await exportFile(app, 'MP4 · H.264 + AAC', solo)
  const soloed = pcm(solo)
  assert.ok(tone(soloed, 500, 0.2, 3.8) < 0.003, 'solo leaks the base track')
  assert.ok(Math.abs(tone(soloed, 1200, 1.2, 2.8) - 0.0625) < 0.01, 'solo tone')
  const mixed = frames(solo, W, H)[36]
  near(
    pixel(mixed, 360, 195),
    pixel(source[36], 360, 195).map((v, i) => (v + red[i]) / 2),
    16,
    'half opacity',
  )

  const info = probe(mp4)
  console.log({
    frames: picture.length,
    duration: info.format.duration,
    sound,
    halfGain: half.overlay[1],
    previewDifference: before,
    afterReload: after,
    playbackMs: Math.round(seen.ms),
  })
} finally {
  await browser.close()
}
