// Music and a voice over a video with its own sound. Checks the file and the sound the preview plays.
import { strict as assert } from 'node:assert'
import { execFileSync } from 'node:child_process'
import { dir, fixture, generate } from './fixture.mjs'
import { editorUrl, exportFile, frames, launch, pcm, tone } from './helpers.mjs'
generate()
const music = dir + '/music.mp3',
  voice = dir + '/voice.wav'
const make = (args, out) => execFileSync('ffmpeg', ['-loglevel', 'error', '-y', ...args.split(' '), out])
// Different channels and rates: 1500 Hz left and 2000 Hz right at 48 kHz, and 800 Hz mono at 44.1 kHz.
make(
  '-f lavfi -i sine=frequency=1500:sample_rate=48000:duration=5 -f lavfi -i sine=frequency=2000:sample_rate=48000:duration=5 -filter_complex [0][1]join=inputs=2:channel_layout=stereo -b:a 192k',
  music,
)
make('-f lavfi -i sine=frequency=800:sample_rate=44100:duration=3', voice)

const near = (value, expected, what) =>
  assert.ok(Math.abs(value - expected) < 0.01, what + ': ' + value.toFixed(4) + ' is not ' + expected)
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
          window.tap.smoothingTimeConstant = 0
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
  }
  await page.goto(editorUrl)
  await idle()
  await page.getByLabel('Import media files').setInputFiles([fixture, music, voice])
  await byName('Add to timeline · fixture.mp4').click()
  await byName('Add to timeline · music.mp3').click()
  await number('Duration', 4)
  await number('Fade in', 1)
  await number('Fade out', 1)
  await byName('Add audio track').click()
  // The voice is dragged from the library to the second audio track, then placed exactly.
  await byName('Add to timeline · voice.wav').dragTo(page.locator('.lane').last(), {
    targetPosition: { x: 200, y: 20 },
  })
  await number('Start', 1)
  await number('Duration', 1.5)
  assert.equal(await page.locator('.lane').last().locator('.audio-clip').count(), 1)
  assert.equal(await page.locator('.audio-clip').count(), 2)
  // Nothing selected shows the track levels.
  await page
    .locator('.lane')
    .first()
    .click({ position: { x: 1000, y: 5 } })
  await number('Audio 1 gain', 50)
  await page.getByTestId('time').getByText('/ 00:00:04:00').waitFor()

  const check = (file) => {
    const left = pcm(file, 0),
      right = pcm(file, 1)
    for (const [from, to] of [
      [0.1, 0.9],
      [1.1, 2.4],
      [2.6, 3.9],
    ])
      near(tone(left, 500, from, to), 0.125, 'video sound')
    near(tone(left, 1500, 1.2, 2.8), 0.0625, 'music left')
    near(tone(right, 2000, 1.2, 2.8), 0.0625, 'music right')
    assert.ok(tone(right, 1500, 1.2, 2.8) < 0.003, 'channels mixed up')
    near(tone(left, 1500, 0.45, 0.55), 0.03125, 'middle of the fade in')
    near(tone(left, 1500, 3.45, 3.55), 0.03125, 'middle of the fade out')
    assert.ok(tone(left, 1500, 0, 0.04) < 0.004, 'fade starts at zero')
    near(tone(left, 800, 1.05, 2.45), 0.125, 'voice')
    // Within 30 ms of both edges of the voice.
    assert.ok(tone(left, 800, 0.9, 0.97) < 0.01 && tone(left, 800, 1.03, 1.1) > 0.11, 'voice start')
    assert.ok(tone(left, 800, 2.4, 2.47) > 0.11 && tone(left, 800, 2.53, 2.6) < 0.01, 'voice end')
    assert.equal(frames(file, 480, 270).length, 96)
  }
  const mp4 = dir + '/audio.mp4',
    webm = dir + '/audio.webm'
  await exportFile(app, 'MP4 · H.264 + AAC', mp4)
  check(mp4)

  await byName('Save project (⌘/Ctrl S)').click()
  await page.getByText('Saved locally').waitFor({ state: 'attached' })
  await page.reload()
  await idle()
  await page.locator('.audio-clip .waveform').nth(1).waitFor()
  const painted = await page.locator('.audio-clip .waveform').evaluateAll((list) =>
    list.map((c) => {
      const { data } = c.getContext('2d').getImageData(0, 0, c.width, c.height)
      return data.filter((v, i) => i % 4 === 3 && v > 0).length
    }),
  )
  assert.ok(
    painted.every((n) => n > 300),
    'waveforms after reload: ' + painted,
  )
  await exportFile(app, 'WebM · VP9 + OPUS', webm)
  check(webm)

  await page.locator('.lane').first().locator('[data-clip]').click()
  await page.keyboard.press('Home')
  await byName('Play (Space)').click()
  const heard = await page.evaluate(async () => {
    const list = [],
      start = performance.now()
    while (performance.now() - start < 7000) {
      await new Promise(requestAnimationFrame)
      const [, , s, f] = document.querySelector('[data-testid=time] b').textContent.split(':').map(Number)
      if (s * 24 + f >= 96) return { list, ms: Math.round(performance.now() - start) }
      const bins = new Float32Array(window.tap.frequencyBinCount)
      window.tap.getFloatFrequencyData(bins)
      const level = (hz) => {
        const at = Math.round((hz * window.tap.fftSize) / window.tap.context.sampleRate)
        return Math.max(...bins.slice(at - 2, at + 3))
      }
      list.push([s + f / 24, level(500), level(800), level(1500)])
    }
    return { list }
  })
  assert.ok(heard.ms, 'Playback did not finish')
  const average = (column, from, to) => {
    const part = heard.list.filter(([t]) => t >= from && t <= to).map((row) => row[column])
    return part.reduce((a, b) => a + b, 0) / part.length
  }
  const levels = {
    video: average(1, 0.4, 3.8),
    voiceBefore: average(2, 0.3, 0.8),
    voice: average(2, 1.3, 2.3),
    voiceAfter: average(2, 2.8, 3.8),
    musicEarly: average(3, 0.25, 0.4),
    music: average(3, 1.3, 2.8),
  }
  for (const key in levels) levels[key] = +levels[key].toFixed(1)
  assert.ok(levels.voice > levels.voiceBefore + 25 && levels.voice > levels.voiceAfter + 25, 'voice timing')
  assert.ok(levels.music > levels.musicEarly + 5, 'fade in preview')
  // Half track gain is 6 dB. The analyser averages both channels, and this tone is only on the left,
  // which is another 6 dB.
  assert.ok(Math.abs(levels.voice - levels.music - 12) < 3, 'music gain ' + JSON.stringify(levels))
  assert.ok(Math.abs(levels.video - levels.voice) < 3, 'video sound in preview')

  await byName('Solo Audio 2').click()
  const solo = dir + '/audio-solo.mp4'
  await exportFile(app, 'MP4 · H.264 + AAC', solo)
  const only = pcm(solo)
  near(tone(only, 800, 1.1, 2.4), 0.125, 'solo voice')
  assert.ok(tone(only, 500, 0.1, 3.9) < 0.003 && tone(only, 1500, 0.1, 3.9) < 0.003, 'solo leaks')
  await byName('Unsolo Audio 2').click()
  await page.locator('.audio-clip').first().click()
  await page.screenshot({ path: dir + '/audio-ui.png' })
  console.log({ painted, playbackMs: heard.ms, previewDb: levels })
} catch (error) {
  await page.screenshot({ path: dir + '/audio-fail.png' })
  throw error
} finally {
  await browser.close()
}
