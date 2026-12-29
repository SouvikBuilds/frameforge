// Two sources whose brightness encodes the frame number, so each blended frame has one expected value.
import { strict as assert } from 'node:assert'
import { execFileSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { dir } from './fixture.mjs'
import { editorUrl, exportFile, frames, launch, pcm, tone } from './helpers.mjs'
mkdirSync(dir, { recursive: true })
const make = (luma, hz, out) =>
  execFileSync('ffmpeg', [
    ...'-loglevel error -y -f lavfi -i color=gray:size=480x270:rate=24:duration=3 -f lavfi -i'.split(' '),
    'sine=frequency=' + hz + ':sample_rate=48000:duration=3',
    '-vf',
    "format=yuv420p,geq=lum='" + luma + "':cb=128:cr=128",
    ...'-c:v libx264 -crf 8 -colorspace bt709 -color_primaries bt709 -color_trc bt709 -c:a aac'.split(' '),
    out,
  ])
const a = dir + '/dissolve-a.mp4',
  b = dir + '/dissolve-b.mp4'
make('30+N', 500, a)
make('220-N', 1200, b)
const grey = (luma) => ((luma - 16) * 255) / 219
/** A runs to 2 s, both blend until 3 s, then B continues with its frame 24. */
function expected(frame) {
  const first = grey(30 + frame),
    second = grey(220 - (frame - 48))
  if (frame < 48) return first
  if (frame >= 72) return second
  const progress = (frame - 48) / 24
  return first * (1 - progress) + second * progress
}
const app = await launch()
const { browser, page, byName, idle } = app
try {
  const total = (text) =>
    page
      .getByTestId('time')
      .getByText('/ ' + text)
      .waitFor()
  const middle = () =>
    page.evaluate(
      () => document.querySelector('.picture canvas').getContext('2d').getImageData(240, 135, 1, 1).data[1],
    )
  const preview = async () => {
    const found = []
    for (const frame of [0, 47, 48, 54, 60, 66, 71, 72, 119]) {
      await page.keyboard.press('Home')
      for (let i = 0; i < frame; i++) await page.keyboard.press('ArrowRight')
      await page.waitForTimeout(150)
      const value = await middle()
      assert.ok(
        Math.abs(value - expected(frame)) < 6,
        'Preview at ' + frame + ': ' + value + ', not ' + expected(frame),
      )
      found.push(Math.round(value - expected(frame)))
    }
    return found
  }
  /** Plays the sequence and returns its length and the longest time without a new frame. */
  const play = async (end) => {
    await page.keyboard.press('Home')
    await page.waitForTimeout(200)
    await byName('Play (Space)').click()
    return page.evaluate(async (end) => {
      const start = performance.now(),
        ctx = document.querySelector('.picture canvas').getContext('2d'),
        list = []
      let last = -1,
        changed = 0,
        longest = 0
      while (performance.now() - start < 9000) {
        await new Promise(requestAnimationFrame)
        const [, , s, f] = document.querySelector('[data-testid=time] b').textContent.split(':').map(Number)
        const frame = s * 24 + f,
          now = performance.now()
        if (frame !== last) {
          if (last > 0) longest = Math.max(longest, now - changed)
          last = frame
          changed = now
        }
        list.push([frame, ctx.getImageData(240, 135, 1, 1).data[1]])
        if (frame >= end) break
      }
      return { ms: Math.round(performance.now() - start), longest: Math.round(longest), last, list }
    }, end)
  }

  await page.goto(editorUrl)
  await idle()
  await page.getByLabel('Import media files').setInputFiles([a, b])
  await byName('Add to timeline · dissolve-a.mp4').click()
  assert.ok(await page.getByRole('button', { name: 'Add cross-dissolve', exact: true }).isDisabled())
  await byName('Add to timeline · dissolve-b.mp4').click()
  await total('00:00:06:00')

  // A plain cut between two files first, as a baseline for playback.
  const cut = await play(144)
  assert.equal(cut.last, 144)

  await page.locator('[data-clip]').nth(1).click()
  await byName('Add cross-dissolve').click()
  await total('00:00:05:00')
  assert.equal(await page.locator('.dissolve').count(), 1)
  assert.equal(await page.getByRole('spinbutton', { name: 'Cross-dissolve', exact: true }).inputValue(), '1')
  await byName('Undo (⌘/Ctrl Z)').click()
  await total('00:00:06:00')
  await byName('Redo (⌘/Ctrl Shift Z)').click()
  await total('00:00:05:00')
  await page.screenshot({ path: dir + '/dissolve-ui.png' })

  const check = (file) => {
    const output = frames(file, 480, 270)
    assert.equal(output.length, 120)
    let worst = 0
    output.forEach((frame, i) => {
      const value = frame[(135 * 480 + 240) * 3 + 1],
        off = Math.abs(value - expected(i))
      worst = Math.max(worst, off)
      assert.ok(off < 5, 'Export at ' + i + ': ' + value + ', not ' + expected(i))
    })
    const sound = pcm(file)
    const level = (hz, at) => tone(sound, hz, at - 0.02, at + 0.02)
    const near = (value, target, what) => assert.ok(Math.abs(value - target) < 0.012, what + ': ' + value)
    near(tone(sound, 500, 0.2, 1.9), 0.125, 'first sound')
    near(tone(sound, 1200, 3.1, 4.8), 0.125, 'second sound')
    near(level(500, 2.5), 0.0625, 'first sound halfway')
    near(level(1200, 2.5), 0.0625, 'second sound halfway')
    near(level(1200, 1.9), 0, 'second sound early')
    near(level(500, 3.1), 0, 'first sound late')
    return +worst.toFixed(1)
  }
  const mp4 = dir + '/dissolve.mp4',
    webm = dir + '/dissolve.webm'
  await exportFile(app, 'MP4 · H.264 + AAC', mp4)
  await exportFile(app, 'WebM · VP9 + OPUS', webm)
  const exported = [check(mp4), check(webm)]
  const shown = await preview()

  await page.getByLabel('Snapping').selectOption({ label: 'Off' })
  await byName('Save project (⌘/Ctrl S)').click()
  await page.getByText('Saved locally').waitFor({ state: 'attached' })
  await page.reload()
  await idle()
  assert.equal(await page.getByLabel('Snapping').inputValue(), '0')

  const afterReload = await preview()
  const played = await play(120)
  assert.equal(played.last, 120)
  // The two elements may be a frame or two apart, so allow a few levels during the blend.
  const wrong = played.list.filter(([f, v]) => f > 1 && f < 118 && Math.abs(v - expected(f)) > 16)
  assert.ok(wrong.length < 4, 'Playback values: ' + JSON.stringify(wrong.slice(0, 8)))
  for (const run of [cut, played]) delete run.list
  console.log({ exported, preview: shown, afterReload, cut, played })
} finally {
  await browser.close()
}
