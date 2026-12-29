// Leftover export files. Chrome has no file storage on file:// pages, so this serves the built site.
import { strict as assert } from 'node:assert'
import { preview } from 'vite'
import { launch } from './helpers.mjs'
const server = await preview({ preview: { host: '127.0.0.1', port: 0 }, logLevel: 'error' })
const { browser, page, idle } = await launch()
try {
  const url = 'http://127.0.0.1:' + server.httpServer.address().port
  const files = () =>
    page.evaluate(async () => {
      const names = []
      for await (const name of (await navigator.storage.getDirectory()).keys()) names.push(name)
      return names.sort()
    })
  const open = async () => {
    await page.goto(url)
    await idle()
    await page.waitForTimeout(500)
  }
  await open()
  await page.evaluate(async () => {
    const root = await navigator.storage.getDirectory()
    for (const name of ['frameforge-output-test', 'other']) await root.getFileHandle(name, { create: true })
  })
  await open()
  assert.deepEqual(await files(), ['frameforge-output-test', 'other'], 'A recent export file must stay')
  await page.clock.setSystemTime(Date.now() + 25 * 3600 * 1000)
  await open()
  assert.deepEqual(await files(), ['other'], 'Only the old export file must go')
  console.log({ cleanup: true })
} finally {
  await browser.close()
  await new Promise((done) => server.httpServer.close(done))
}
