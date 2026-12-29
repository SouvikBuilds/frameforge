// Opens a stored schema 1 record, saves it, and checks the backup and the export.
import { strict as assert } from 'node:assert'
import { readFileSync } from 'node:fs'
import { dir, fixture, generate } from './fixture.mjs'
import { editorUrl, exportFile, launch } from './helpers.mjs'
import { inspect } from './inspect.mjs'
generate()
const app = await launch()
const { browser, page, byName, idle } = app
const id = '00000000-0000-4000-8000-000000000001'
const read = (store, key) =>
  page.evaluate(
    ([store, key]) =>
      new Promise((resolve, reject) => {
        const open = indexedDB.open('frameforge-local')
        open.onsuccess = () => {
          const req = open.result.transaction(store).objectStore(store).get(key)
          req.onsuccess = () => resolve(req.result)
          req.onerror = () => reject(req.error)
        }
      }),
    [store, key],
  )
try {
  await page.goto(editorUrl)
  await idle()
  await byName('Save project (⌘/Ctrl S)').click()
  await page.getByText('Saved locally').waitFor({ state: 'attached' })
  const bytes = readFileSync(fixture)
  const old = {
    schemaVersion: 1,
    id,
    name: 'Phase 1 project',
    created: 1,
    modified: 2,
    canvas: { width: 480, height: 270, fps: 24, background: '#000000' },
    assets: [
      {
        id: id.replace(/1$/, '2'),
        storageId: id.replace(/1$/, '3'),
        name: 'fixture.mp4',
        mime: 'video/mp4',
        size: bytes.length,
        modified: 1,
        width: 480,
        height: 270,
        duration: 4000000,
        firstUs: 0,
        fps: 24,
        codec: 'avc',
        audio: { codec: 'aac', channels: 1, rate: 44100 },
      },
    ],
    sequence: {
      id: id.replace(/1$/, '4'),
      name: 'Sequence 01',
      track: {
        id: id.replace(/1$/, '5'),
        type: 'video',
        name: 'Video 1',
        muted: false,
        clips: [
          { id: id.replace(/1$/, '6'), assetId: id.replace(/1$/, '2'), inUs: 500000, outUs: 1500000 },
          { id: id.replace(/1$/, '7'), assetId: id.replace(/1$/, '2'), inUs: 1500000, outUs: 4000000 },
        ],
      },
    },
  }
  await page.evaluate(
    ([old, base64]) =>
      new Promise((resolve, reject) => {
        const data = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))
        const open = indexedDB.open('frameforge-local')
        open.onsuccess = () => {
          const tx = open.result.transaction(['projects', 'files', 'settings'], 'readwrite')
          tx.objectStore('projects').put(old, old.id)
          tx.objectStore('projects').put({ schemaVersion: 99, id: 'newer', assets: [] }, 'newer')
          tx.objectStore('files').put(
            new File([data], 'fixture.mp4', { type: 'video/mp4', lastModified: 1 }),
            old.assets[0].storageId,
          )
          tx.objectStore('settings').put(old.id, 'last')
          tx.oncomplete = resolve
          tx.onabort = () => reject(tx.error)
        }
      }),
    [old, bytes.toString('base64')],
  )
  await page.reload()
  await idle()
  await page.locator('[data-clip]').nth(1).waitFor()
  assert.equal(await page.getByLabel('Project name').inputValue(), 'Phase 1 project')
  // Opening alone must not rewrite the record.
  assert.deepEqual(await read('projects', id), old)
  const file = dir + '/migrated.mp4'
  await exportFile(app, 'MP4 · H.264 + AAC', file)
  const result = inspect(file)
  await byName('Save project (⌘/Ctrl S)').click()
  await page.getByText('Saved locally').waitFor({ state: 'attached' })
  assert.equal((await read('projects', id)).schemaVersion, 10)
  assert.deepEqual(await read('settings', 'before-schema-10:' + id), old)
  // A second save must keep the original backup.
  await byName('Mute Video 1').click()
  await byName('Save project (⌘/Ctrl S)').click()
  await page.getByText('Saved locally').waitFor({ state: 'attached' })
  assert.deepEqual(await read('settings', 'before-schema-10:' + id), old)
  // A record from a newer version stays and does not hide other projects.
  await byName('Open project').click()
  await page.getByText('cannot be read by this version').waitFor()
  await page.getByText('Phase 1 project (open)').waitFor()
  assert.equal((await read('projects', 'newer')).schemaVersion, 99)
  console.log({ migrated: true, ...result })
} finally {
  await browser.close()
}
