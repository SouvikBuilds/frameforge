// Cutting silence, lowering music under speech, clearer voice and volume, checked in exported sound.
import { strict as assert } from 'node:assert'
import { execFileSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { dir } from './fixture.mjs'
import { editorUrl, exportFile, launch, pcm, probe, stored, tone } from './helpers.mjs'
mkdirSync(dir, { recursive: true })
const talk = dir + '/talk.mp4',
  music = dir + '/bed.wav'
// A voice stand-in with syllables: sound from 1 to 3 s, 5 to 7 s and 9 to 10 s of 12 s.
const voice =
  '0.4*sin(2*PI*600*t)*(0.55+0.45*sin(2*PI*4*t))*(between(t,1,3)+between(t,5,7)+between(t,9,10))+0.0006*sin(2*PI*90*t)'
const run = (args, out) => execFileSync('ffmpeg', ['-loglevel', 'error', '-y', ...args, out])
run(
  [
    '-f',
    'lavfi',
    '-i',
    'color=gray:size=320x180:rate=25:duration=12',
    '-f',
    'lavfi',
    '-i',
    "aevalsrc='" + voice + "':s=48000:d=12",
    ...'-c:v libx264 -pix_fmt yuv420p -c:a aac -b:a 192k -shortest'.split(' '),
  ],
  talk,
)
run(['-f', 'lavfi', '-i', 'sine=frequency=2000:sample_rate=48000:duration=12'], music)
const app = await launch()
const { browser, page, byName, idle } = app
const format = 'MP4 · H.264 + AAC'
const report = {}
try {
  await page.goto(editorUrl)
  await idle()
  await page.getByLabel('Import media files').setInputFiles([talk, music])
  await idle()
  await byName('Add to timeline · talk.mp4').click()
  await page.keyboard.press('Home')
  await byName('Add to timeline · bed.wav').click()

  await byName('Lower music under speech').click()
  await byName('Lower the music').click()
  await page.locator('dialog').waitFor({ state: 'detached' })
  await exportFile(app, format, dir + '/ducked.mp4')
  let sound = pcm(dir + '/ducked.mp4')
  const bed = (from, to) => tone(sound, 2000, from, to)
  const levels = [bed(4, 4.4), bed(1.4, 2.8), bed(5.4, 6.8), bed(11, 11.8)]
  report.duck = levels.map((v) => +(v / levels[3]).toFixed(3))
  assert.ok(
    Math.abs(report.duck[1] - 0.25) < 0.03 && Math.abs(report.duck[2] - 0.25) < 0.03,
    String(report.duck),
  )
  assert.ok(report.duck[0] > 0.9, String(report.duck))
  await page.screenshot({ path: dir + '/duck-ui.png' })

  await byName('Cut silent parts').click()
  await page.getByRole('combobox', { name: 'Voice', exact: true }).selectOption({ label: 'Only Video 1' })
  await byName('Find silent parts').click()
  const cut = page.getByRole('button', { name: /^Cut \d+ silent parts$/ })
  await cut.waitFor()
  report.found = await page.locator('dialog [role=status]').textContent()
  await page.screenshot({ path: dir + '/silence-ui.png' })
  await cut.click()
  await page.locator('dialog').waitFor({ state: 'detached' })
  const p = await stored(app)
  const lane = (type) => p.sequence.tracks.find((t) => t.type === type).clips
  const clips = lane('video')
  report.clips = clips.map((c) => [c.startUs, c.durationUs, c.inUs].map((n) => +(n / 1e6).toFixed(2)))
  assert.equal(clips.length, 3)
  ;[1, 5, 9].forEach((start, i) => {
    const early = start - clips[i].inUs / 1e6
    assert.ok(early >= 0.02 && early < 0.35, 'Clip ' + i + ' starts ' + early + ' s before the voice')
  })
  assert.equal(lane('audio').length, 1)
  assert.equal(lane('audio')[0].durationUs, 12e6)

  // The voice has no gaps now. Only its track is heard.
  await page.getByRole('button', { name: /^Mute Audio 1/ }).click()
  const all = async (name) => {
    await exportFile(app, format, dir + '/' + name + '.mp4')
    return pcm(dir + '/' + name + '.mp4')
  }
  sound = await all('cut')
  const loud = []
  const end = (clips[2].startUs + clips[2].durationUs) / 1e6
  for (let t = 0; t + 0.5 < end; t += 0.5) loud.push(tone(sound, 600, t, t + 0.5))
  report.voice = loud.map((v) => +v.toFixed(2))
  assert.ok(Math.min(...loud) > 0.05, 'A silent half second is left: ' + report.voice)
  assert.ok(Math.abs(probe(dir + '/cut.mp4').format.duration - 12) < 0.1)

  // Volume and the voice filters.
  await page
    .locator('[data-clip]')
    .filter({ hasText: 'talk' })
    .first()
    .click({ position: { x: 30, y: 12 } })
  await page.getByRole('slider', { name: 'Clip volume' }).fill('20')
  await byName('Set a good volume').click()
  await page.locator('dialog').waitFor({ state: 'detached' })
  report.volume = +(await page.getByRole('slider', { name: 'Clip volume' }).inputValue())
  const measured = tone(sound, 600, 0.6, 1.8)
  assert.ok(report.volume > 25 && report.volume < 120, 'Volume ' + report.volume)
  report.measured = +measured.toFixed(3)
  const quiet = await all('before-clear')
  await page.getByLabel('Clearer voice').check()
  const clear = await all('clear')
  const change = (hz) => 20 * Math.log10(tone(clear, hz, 0.6, 1.8) / tone(quiet, hz, 0.6, 1.8))
  report.clear = +change(600).toFixed(2)
  assert.ok(Math.abs(report.clear) < 1.5, 'The voice itself changed by ' + report.clear + ' dB')
  console.log(JSON.stringify(report))
} finally {
  await browser.close()
}
