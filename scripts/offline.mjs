// Lists every built file in the service worker, so the installed editor starts without a network.
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
const files = readdirSync('dist', { recursive: true, withFileTypes: true })
  .filter((f) => f.isFile() && !['sw.js', 'third-party-notices.txt'].includes(f.name))
  .map((f) => (f.parentPath + '/' + f.name).replace(/^dist\/?/, ''))
  .sort()
const hash = createHash('sha256')
for (const file of files) hash.update(file).update(readFileSync('dist/' + file))
const version = 'frameforge-' + hash.digest('hex').slice(0, 16)
writeFileSync(
  'dist/sw.js',
  `const version = ${JSON.stringify(version)}
const files = ${JSON.stringify(['./', ...files])}
self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(version).then((cache) => cache.addAll(files)))
})
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k.startsWith('frameforge-') && k !== version).map((k) => caches.delete(k))),
      ),
  )
})
// Only files of the editor itself. Quotes and models go to the network as before.
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url)
  if (event.request.method !== 'GET' || url.origin !== location.origin) return
  event.respondWith(
    caches.open(version).then(async (cache) => (await cache.match(event.request, { ignoreSearch: true })) ?? fetch(event.request)),
  )
})
`,
)
