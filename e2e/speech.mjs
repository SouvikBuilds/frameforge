// Real speech recognition with the real models. Model files are downloaded once into .test-results/models.
// The spoken sentences come from macOS voices, so this suite runs on a Mac only.
import { strict as assert } from 'node:assert'
import { execFileSync } from 'node:child_process'
import { createReadStream, existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs'
import http from 'node:http'
import { dir } from './fixture.mjs'
import { editorUrl, exportFile, frames, launch } from './helpers.mjs'
const store = dir + '/models'
mkdirSync(store, { recursive: true })
const bengali = [
  'Piya',
  'bengali',
  [
    ['আমি বাংলায় গান গাই', 1],
    ['আজ আকাশ খুব সুন্দর', 6],
  ],
]
const spoken = {
  en: [
    'Samantha',
    'english',
    [
      ['Dream big and start small.', 1],
      ['Never stop learning new things.', 6],
    ],
  ],
  bn: bengali,
}
/** Each sentence at its start time, over a grey picture. */
function record(id) {
  const [voice, , lines] = spoken[id]
  const files = lines.map(([text], i) => {
    const file = dir + '/speech-' + id + i + '.aiff'
    execFileSync('say', ['-v', voice, '-o', file, text])
    return file
  })
  const out = dir + '/speech-' + id + '.mp4'
  const delays = lines.map(([, at], i) => '[' + i + ':a]adelay=' + at * 1000 + ':all=1[s' + i + ']')
  const mixed = lines.map((_, i) => '[s' + i + ']').join('') + 'amix=' + lines.length + ':normalize=0,apad[a]'
  execFileSync('ffmpeg', [
    ...'-loglevel error -y'.split(' '),
    ...files.flatMap((f) => ['-i', f]),
    ...'-f lavfi -i color=gray:size=480x270:rate=24:duration=10 -filter_complex'.split(' '),
    [...delays, mixed].join(';'),
    ...('-map ' + lines.length + ':v -map [a] -t 10 -pix_fmt yuv420p -c:v libx264 -c:a aac').split(' '),
    out,
  ])
  const lengths = files.map((f) =>
    Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f])),
  )
  return { out, lines: lines.map(([text, at], i) => ({ text, from: at, to: at + lengths[i] })) }
}
const plain = (text) =>
  text
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\s]/gu, '')
    .trim()
    .split(/\s+/)
    .join(' ')
const server = http.createServer((request, response) => {
  const file = store + request.url
  response.setHeader('access-control-allow-origin', '*')
  response.setHeader('content-length', statSync(file).size)
  createReadStream(file).pipe(response)
})
await new Promise((done) => server.listen(0, '127.0.0.1', done))
const app = await launch()
const { browser, page, byName, idle } = app
let network = 0
page.on('console', (m) => m.type() === 'error' && console.log('console', m.text().slice(0, 300)))
try {
  await page.route(/^https:/, async (route) => {
    network++
    const file =
      store +
      '/' +
      route
        .request()
        .url()
        .replace(/^https:../, '')
        .replace(/[^\w.-]/g, '_')
    const headers = { 'access-control-allow-origin': '*' }
    if (!existsSync(file)) {
      const response = await fetch(route.request().url())
      if (!response.ok) {
        await route.fulfill({ status: response.status, headers, body: '' })
        return
      }
      writeFileSync(file, Buffer.from(await response.arrayBuffer()))
    }
    // Model files are too large to hand over through the test tool.
    const location = 'http://127.0.0.1:' + server.address().port + '/' + file.split('/').at(-1)
    await route.fulfill({ status: 302, headers: { ...headers, location } })
  })
  const chosen = process.argv[2] ? [process.argv[2]] : ['en', 'bn']
  for (const id of chosen) {
    const { out, lines } = record(id)
    await page.goto(editorUrl)
    await idle()
    await byName('New project').click()
    await byName('Create project').click()
    await idle()
    await page.getByLabel('Import media files').setInputFiles(out)
    await byName('Add to timeline · speech-' + id + '.mp4').click()
    assert.equal(network, 0, 'Nothing may be downloaded before subtitles start')
    const make = async () => {
      await byName('Automatic subtitles').click()
      await page.getByLabel('Spoken language').selectOption(id)
      const began = Date.now()
      await byName('Create subtitles').click()
      const alert = page.locator('dialog [role=alert]')
      await Promise.race([
        page.locator('dialog').waitFor({ state: 'detached', timeout: 200000 }),
        alert.waitFor({ timeout: 200000 }).then(async () => {
          throw Error(await alert.textContent())
        }),
      ])
      return (Date.now() - began) / 1000
    }
    const first = await make()
    const requests = network
    const found = await page.evaluate(
      () =>
        new Promise((done) => {
          const request = indexedDB.open('frameforge-models')
          request.onsuccess = () => {
            const all = request.result.transaction('files').objectStore('files').getAllKeys()
            all.onsuccess = () => {
              request.result.close()
              done(all.result.length)
            }
          }
        }),
    )
    assert.ok(found > 3, 'The model was not stored')
    const items = []
    const clips = page.locator('[data-clip]').filter({ hasNotText: 'speech-' })
    for (let i = 0; i < (await clips.count()); i++) {
      await clips.nth(i).click()
      const read = (name) => page.getByRole('spinbutton', { name, exact: true }).inputValue().then(Number)
      const from = await read('Start')
      items.push({
        text: await page.getByLabel('Title text').inputValue(),
        from,
        to: +(from + (await read('Duration'))).toFixed(2),
      })
    }
    console.log(id, JSON.stringify({ first, items, lines }))
    // Captions belong to the sentence that is spoken at that time.
    for (const line of lines) {
      const own = items.filter((c) => c.from > line.from - 0.6 && c.to < line.to + 1)
      assert.ok(own.length, 'No caption at ' + line.from)
      if (id === 'en') assert.equal(plain(own.map((c) => c.text).join(' ')), plain(line.text))
      else assert.ok(own.every((c) => /\p{Script=Bengali}/u.test(c.text)))
    }
    if (id === 'en') {
      // The text is part of the exported picture only while it is spoken.
      const file = dir + '/speech.mp4'
      await exportFile(app, 'MP4 · H.264 + AAC', file)
      const white = frames(file, 480, 270).map((f) => f.filter((v) => v > 230).length)
      assert.ok(white[Math.round((items[0].from + 0.4) * 24)] > 300)
      assert.equal(white[Math.round(4.5 * 24)], 0)
      await page.screenshot({ path: dir + '/speech-ui.png' })
      // The second time nothing is downloaded, also after a reload.
      await byName('Save project (⌘/Ctrl S)').click()
      await page.getByText('Saved locally').waitFor({ state: 'attached' })
      await page.reload()
      await idle()
      const again = await make()
      assert.equal(network, requests, 'The stored model was downloaded again')
      await byName('Automatic subtitles').click()
      await byName('Delete downloaded speech models').click()
      await byName('Delete downloaded speech models').waitFor({ state: 'detached' })
      await byName('Close').click()
      console.log(JSON.stringify({ again }))
    }
    network = 0
  }
} finally {
  await browser.close()
  server.close()
}
