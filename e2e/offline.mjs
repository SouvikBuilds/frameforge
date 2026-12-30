// The web build can be installed and starts without a network. Serves dist on this computer only.
import { strict as assert } from 'node:assert'
import { createReadStream, existsSync, statSync } from 'node:fs'
import http from 'node:http'
import { extname } from 'node:path'
import { fixture, generate } from './fixture.mjs'
import { launch } from './helpers.mjs'
generate()
const types = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.png': 'image/png',
  '.webmanifest': 'application/manifest+json',
  '.wasm': 'application/wasm',
}
const server = http.createServer((request, response) => {
  const path = new URL(request.url, 'http://x').pathname
  const file = 'dist' + (path === '/' ? '/index.html' : path)
  if (path.includes('..') || !existsSync(file) || !statSync(file).isFile()) {
    response.writeHead(404).end()
    return
  }
  response.setHeader('content-type', types[extname(file)] ?? 'application/octet-stream')
  createReadStream(file).pipe(response)
})
await new Promise((done) => server.listen(0, '127.0.0.1', done))
const url = 'http://127.0.0.1:' + server.address().port + '/'
const { browser, page, byName, idle } = await launch()
try {
  // A first visit can lose the network before the service worker controls the page.
  const first = await browser.newPage({ serviceWorkers: 'block' })
  await first.goto(url)
  await first.context().setOffline(true)
  const input = first.getByLabel('Import media files')
  await input.waitFor({ state: 'attached' })
  await first.locator('.busy').waitFor({ state: 'hidden' })
  await input.setInputFiles(fixture)
  await first.getByRole('button', { name: 'Add to timeline · fixture.mp4' }).click()
  await first.locator('[data-clip]').waitFor()
  await first.close()

  await page.goto(url)
  await idle()
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined))
  const session = await page.context().newCDPSession(page)
  const { errors, url: manifest } = await session.send('Page.getAppManifest')
  assert.ok(manifest.endsWith('/manifest.webmanifest'))
  assert.deepEqual(errors, [])
  const { installabilityErrors } = await session.send('Page.getInstallabilityErrors')
  // Test browsers use private windows, which can never install.
  const blocking = installabilityErrors.map((e) => e.errorId).filter((id) => id !== 'in-incognito')
  assert.deepEqual(blocking, [])
  await page.reload()
  await idle()
  server.closeAllConnections()
  await new Promise((done) => server.close(done))
  await page.reload()
  await idle()
  await byName('Add title at playhead (T)').click()
  assert.equal(await page.locator('.title-clip').count(), 1)
  console.log(JSON.stringify({ firstImportOffline: true, installable: true, offline: true }))
} finally {
  await browser.close()
  server.close()
}
