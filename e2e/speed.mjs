// Clip speed and volume in preview, playback and export.
import { strict as assert } from 'node:assert'
import { execFileSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { dir } from './fixture.mjs'
import { editorUrl, exportFile, frames, launch, pcm, tone } from './helpers.mjs'
mkdirSync(dir, { recursive: true })
const [W, H] = [480, 270]
const source = dir + '/speed-source.mp4',
  music = dir + '/speed-music.wav'
// Brightness encodes the frame number. The sound is 1000 Hz.
execFileSync('ffmpeg', [
  ...'-loglevel error -y -f lavfi -i color=gray:size=480x270:rate=24:duration=3 -f lavfi -i'.split(' '),
  'sine=frequency=1000:sample_rate=48000:duration=3',
  '-vf',
  "format=yuv420p,geq=lum='40+2*N':cb=128:cr=128",
  ...'-c:v libx264 -crf 4 -colorspace bt709 -color_primaries bt709 -color_trc bt709 -c:a aac'.split(' '),
  source,
])
execFileSync('ffmpeg', [...'-loglevel error -y -f lavfi -i sine=frequency=700:duration=2'.split(' '), music])
const app = await launch()
const { browser, page, byName, idle } = app
try {
  // Copies whatever reaches the speakers into an analyser.
  await page.addInitScript(() => {
    const connect = AudioNode.prototype.connect
    AudioNode.prototype.connect = function (target, ...rest) {
      if (target instanceof AudioDestinationNode) {
        if (!window.tap) {
          window.tap = target.context.createAnalyser()
          window.tap.fftSize = 4096
        }
        connect.call(this, window.tap)
      }
      return connect.call(this, target, ...rest)
    }
  })
  const number = async (label, value) => {
    const field = page.getByRole('spinbutton', { name: label, exact: true })
    await field.fill(String(value))
    await field.press('Enter')
    await field.blur()
  }
  const shot = async (frame) => {
    await page.evaluate(() => document.activeElement?.blur())
    await page.keyboard.press('Home')
    for (let i = 0; i < frame; i++) await page.keyboard.press('ArrowRight')
    await page.waitForTimeout(150)
    return page.evaluate(() => {
      const c = document.querySelector('.picture canvas')
      return c.getContext('2d').getImageData(240, 135, 1, 1).data[0]
    })
  }
  const exported = async (name) => {
    const file = dir + '/speed-' + name + '.mp4'
    await exportFile(app, 'MP4 · H.264 + AAC', file)
    return { list: frames(file, W, H), sound: pcm(file) }
  }
  const total = () => page.getByTestId('time').textContent()
  const report = {}
  await page.goto(editorUrl)
  await idle()
  await page.getByLabel('Import media files').setInputFiles([source, music])
  await idle()
  await byName('Add to timeline · speed-source.mp4').click()
  const normal = await exported('plain')
  const plain = tone(normal.sound, 1000, 0.3, 1.2)
  // Compression shifts the brightness a little, so frames are compared with the clip at normal speed.
  const grey = (n) => normal.list[n][(135 * W + 240) * 3]
  for (const [percent, count, step] of [
    [50, 144, 0.5],
    [200, 36, 2],
  ]) {
    await byName('Play at ' + percent / 100 + '× speed').click()
    const { list, sound } = await exported(String(percent))
    assert.equal(list.length, count)
    const seconds = count / 24
    const found = []
    for (const frame of [0, 9, Math.floor(count / 2), count - 2]) {
      const wanted = grey(Math.floor(frame * step)),
        got = [await shot(frame), list[frame][(135 * W + 240) * 3]]
      found.push(got)
      for (const v of got)
        assert.ok(Math.abs(v - wanted) < 2, percent + '%, frame ' + frame + ': ' + v + ', not ' + wanted)
    }
    const at = (hz) => tone(sound, hz, 0.2, seconds - 0.2) / plain
    const levels = [at(1000), at(1000 * step)]
    assert.ok(levels[0] > 0.9 && levels[1] < 0.05, percent + '% sound: ' + levels)
    report[percent] = { found, levels: levels.map((n) => +n.toFixed(3)) }
  }
  assert.ok((await total()).includes('00:00:01:12'))

  // Volume, in the file and at the speakers.
  await byName('Play at 0.5× speed').click()
  await page.getByRole('slider', { name: 'Clip volume' }).fill('50')
  const half = tone((await exported('half')).sound, 1000, 0.3, 5) / plain
  assert.ok(Math.abs(half - 0.5) < 0.04, 'Half volume is ' + half)
  await page.screenshot({ path: dir + '/speed-ui.png' })

  // Playback keeps the pace and the pitch.
  await page.evaluate(() => document.activeElement?.blur())
  await page.keyboard.press('Home')
  await page.keyboard.press('Space')
  const clock = () =>
    page.evaluate(() => {
      const text = document.querySelector('[data-testid=time]').textContent.split('/')[0].trim()
      const [h, m, s, f] = text.split(':').map(Number)
      const v = [...document.querySelectorAll('.picture canvas')][0]
      return {
        now: performance.now() / 1000,
        time: h * 3600 + m * 60 + s + f / 24,
        grey: v.getContext('2d').getImageData(240, 135, 1, 1).data[0],
      }
    })
  await page.waitForTimeout(1200)
  const one = await clock()
  await page.waitForTimeout(2000)
  const two = await clock()
  const pitch = await page.evaluate(() => {
    const { tap } = window
    const bins = new Float32Array(tap.frequencyBinCount)
    tap.getFloatFrequencyData(bins)
    return (bins.indexOf(Math.max(...bins)) * tap.context.sampleRate) / tap.fftSize
  })
  await page.keyboard.press('Space')
  report.playback = {
    pace: +((two.time - one.time) / (two.now - one.now)).toFixed(3),
    pitch: Math.round(pitch),
    offset: +(two.grey - grey(Math.floor(two.time * 24 * 0.5))).toFixed(1),
  }
  assert.ok(Math.abs(report.playback.pace - 1) < 0.06, JSON.stringify(report.playback))
  assert.ok(
    Math.abs(pitch - 1000) < 30 && Math.abs(report.playback.offset) < 6,
    JSON.stringify(report.playback),
  )

  // A music clip at half speed keeps its pitch too, and everything survives a reload.
  await page.getByRole('slider', { name: 'Clip volume' }).fill('0')
  await page.evaluate(() => document.activeElement?.blur())
  await page.keyboard.press('Home')
  await byName('Add to timeline · speed-music.wav').click()
  await number('Speed', 50)
  const { sound } = await exported('music')
  report.music = [tone(sound, 700, 0.5, 3.5), tone(sound, 350, 0.5, 3.5), tone(sound, 1000, 0.5, 3.5)].map(
    (n) => +n.toFixed(3),
  )
  assert.ok(report.music[0] > 0.1 && report.music[1] < 0.01 && report.music[2] < 0.01, String(report.music))
  await byName('Save project (⌘/Ctrl S)').click()
  await page.getByText('Saved locally').waitFor({ state: 'attached' })
  await page.reload()
  await idle()
  assert.ok((await total()).includes('00:00:06:00'))
  assert.equal(await page.locator('[data-clip]').filter({ hasText: '0.5×' }).count(), 2)
  console.log(JSON.stringify(report))
} finally {
  await browser.close()
}
