// The web build under the rules of vercel.json, with real downloads (about 160 MB). Not part of the regression.
// Usage: node e2e/site.mjs [folder with dist and vercel.json]. Needs the clips of the speech and background suites.
import { strict as assert } from 'node:assert'
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs'
import http from 'node:http'
import { extname } from 'node:path'
import { dir } from './fixture.mjs'
import { exportFile, launch, probe } from './helpers.mjs'
const root = process.argv[2] ?? '.'
const { headers } = JSON.parse(readFileSync(root + '/vercel.json', 'utf8'))
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png' }
const server = http.createServer((request, response) => {
  const path = new URL(request.url, 'http://x').pathname
  const file = root + '/dist' + (path === '/' ? '/index.html' : path)
  for (const rule of headers)
    if (new RegExp('^' + rule.source + '$').test(path))
      for (const { key, value } of rule.headers) response.setHeader(key, value)
  if (path.includes('..') || !existsSync(file) || !statSync(file).isFile()) {
    response.writeHead(404).end()
    return
  }
  response.setHeader('content-type', types[extname(file)] ?? 'application/octet-stream')
  createReadStream(file).pipe(response)
})
await new Promise((done) => server.listen(0, '127.0.0.1', done))
const app = await launch()
const { browser, page, byName, idle } = app
const blocked = new Set()
page.on('console', (m) => {
  if (/Content Security|Refused|violates/.test(m.text())) blocked.add(m.text().slice(0, 220))
})
const report = {}
/** Waits for a dialog to finish, or returns its message. */
const outcome = async (timeout) => {
  const alert = page.locator('dialog [role=alert]')
  return Promise.race([
    page
      .locator('dialog')
      .waitFor({ state: 'detached', timeout })
      .then(() => 'ok'),
    alert.waitFor({ timeout }).then(() => alert.textContent()),
  ]).catch((e) => e.message.slice(0, 120))
}
try {
  await page.goto('http://127.0.0.1:' + server.address().port + '/')
  await idle()
  await page
    .getByLabel('Import media files')
    .setInputFiles([dir + '/speech-en.mp4', dir + '/portrait/portrait.mp4'])
  await idle()
  await byName('Add a quote').click()
  const choices = page.locator('.quotes > button:not([class])')
  report.quotes = await choices
    .first()
    .waitFor({ timeout: 15000 })
    .then(
      () => 'ok',
      () => 'failed',
    )
  await byName('Close').click()
  await byName('Add to timeline · portrait.mp4').click()
  await byName('Remove background').click()
  await byName('Start').click()
  report.background = await outcome(80000)
  if (report.background !== 'ok') await byName('Close').click()
  await byName('Delete clip (Backspace)').click()
  await byName('Add to timeline · speech-en.mp4').click()
  await byName('Automatic subtitles').click()
  await page.getByLabel('Spoken language').selectOption('en')
  await byName('Create subtitles').click()
  report.subtitles = await outcome(100000)
  if (report.subtitles !== 'ok') await byName('Close').click()
  report.lines = await page.locator('.title-clip').count()
  await exportFile(app, 'MP4 · H.264 + AAC', dir + '/site.mp4')
  report.export = probe(dir + '/site.mp4').streams.map((s) => s.codec_name)
  console.log(JSON.stringify({ report, blocked: [...blocked] }, null, 1))
  assert.deepEqual([report.quotes, report.background, report.subtitles], ['ok', 'ok', 'ok'])
} finally {
  await browser.close()
  server.close()
}
