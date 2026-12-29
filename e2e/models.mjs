// Hands stored copies of the real model files to the editor. They are downloaded once into .test-results/models.
import { createReadStream, existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs'
import http from 'node:http'
import { dir } from './fixture.mjs'
const store = dir + '/models'
export async function serveModels(page) {
  mkdirSync(store, { recursive: true })
  const seen = { count: 0 }
  const server = http.createServer((request, response) => {
    const file = store + request.url
    response.setHeader('access-control-allow-origin', '*')
    response.setHeader('content-length', statSync(file).size)
    createReadStream(file).pipe(response)
  })
  await new Promise((done) => server.listen(0, '127.0.0.1', done))
  await page.route(/^https:/, async (route) => {
    seen.count++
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
  return { seen, close: () => server.close() }
}
