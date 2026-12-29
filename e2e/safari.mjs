// Exports a dissolve, a bundled-font title and music in the installed Safari, from a server and from a file.
// The same page runs in Chrome first, which separates mistakes in this test from Safari problems.
import { strict as assert } from 'node:assert'
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import http from 'node:http'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { generatePair, expected } from './dissolve-media.mjs'
import { dir } from './fixture.mjs'
import { frames, launch, pcm, tone } from './helpers.mjs'

const [a, b] = generatePair('safari')
const music = dir + '/safari-music.wav'
execFileSync('ffmpeg', [
  ...'-loglevel error -y -f lavfi -i sine=frequency=2000:sample_rate=44100:duration=5'.split(' '),
  music,
])
const media = { 'a.mp4': a, 'b.mp4': b, 'music.wav': music }
let run = '',
  finish
const body = (request) =>
  new Promise((done) => {
    const parts = []
    request.on('data', (d) => parts.push(d))
    request.on('end', () => done(Buffer.concat(parts)))
  })
let html = ''
const server = http.createServer(async (request, response) => {
  const [, kind, name] = request.url.split('/')
  response.setHeader('access-control-allow-origin', '*')
  if (request.method === 'POST') {
    const data = await body(request)
    if (kind === 'file') writeFileSync(dir + '/safari-' + run + '-' + name, data)
    if (kind === 'done') finish(JSON.parse(data))
    response.end()
  } else if (kind === 'media') response.end(readFileSync(media[name]))
  else {
    response.setHeader('content-type', 'text/html')
    response.end(html)
  }
})
await new Promise((done) => server.listen(0, '127.0.0.1', done))
const origin = 'http://127.0.0.1:' + server.address().port
const page =
  '<script type="module">const server=' +
  JSON.stringify(origin) +
  ';' +
  readFileSync('e2e/safari-page.js', 'utf8') +
  '</script></body>'
const app = readFileSync('../FrameForge.html', 'utf8')
const at = app.lastIndexOf('</body>')
// A separate storage name keeps the test away from real projects.
html = (app.slice(0, at) + page + app.slice(at + 7))
  .replaceAll('frameforge-local', 'frameforge-safari-test-' + process.pid)
  .replaceAll('frameforge-media', 'frameforge-safari-media')
const local = resolve(dir, 'safari.html')
writeFileSync(local, html)

/** The green channel of a grey picture with the Faded filter. */
const faded = (v) => (((v / 255 - 0.5) * 0.9 + 0.5) * 0.85 + 0.09) * 255
function check(name) {
  const file = dir + '/safari-' + run + '-' + name
  const output = frames(file, 480, 270)
  assert.ok(Math.abs(output.length - 120) <= 1, name + ' has ' + output.length + ' frames')
  // A corner, away from the title.
  const off = output.map((f, i) => Math.abs(f[(20 * 480 + 20) * 3 + 1] - faded(expected(i))))
  const bright = output[24].filter((v, i) => i % 3 === 1 && v > 200).length
  const sound = pcm(file)
  const color = JSON.parse(
    execFileSync('ffprobe', [
      ...'-v error -select_streams v -show_entries stream=color_range -of json'.split(' '),
      file,
    ]),
  ).streams[0].color_range
  assert.notEqual(color, 'pc', 'The pixels are limited range')
  // Safari converts WebM colors slightly differently.
  assert.ok(Math.max(...off) < (name === 'VP9' ? 16 : 5), name + ' picture: ' + Math.max(...off))
  assert.ok(bright > 1500, name + ' has no title')
  for (const [hz, from, to, level] of [
    [2000, 1, 4, 0.125],
    [500, 2.48, 2.52, 0.0625],
    [1200, 2.48, 2.52, 0.0625],
  ])
    assert.ok(Math.abs(tone(sound, hz, from, to) - level) < 0.012, name + ' sound ' + hz)
  return {
    worst: +Math.max(...off).toFixed(1),
    titlePixels: bright,
    music: +tone(sound, 2000, 1, 4).toFixed(3),
    firstHalfway: +tone(sound, 500, 2.48, 2.52).toFixed(3),
    secondHalfway: +tone(sound, 1200, 2.48, 2.52).toFixed(3),
  }
}
async function measure(name, open) {
  run = name
  const done = new Promise((resolve, reject) => {
    finish = resolve
    setTimeout(() => reject(Error(name + ' sent no result')), 50000).unref()
  })
  await open()
  const result = await done
  console.log(name, result)
  for (const [codec, id] of [
    ['H.264', 'H264'],
    ['VP9', 'VP9'],
  ]) {
    assert.equal(result[codec], 'exported')
    console.log(' ', codec, check(id))
  }
}
const safari = (url) => () => execFileSync('open', ['-g', '-a', 'Safari', url])
const chrome = await launch()
try {
  await measure('chrome', () => chrome.page.goto(origin))
  await chrome.browser.close()
  await measure('safari-server', safari(origin))
  await measure('safari-file', safari(pathToFileURL(local).href))
} finally {
  await chrome.browser.close()
  server.closeAllConnections()
  server.close()
}
