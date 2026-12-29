// Plays a project and measures how evenly the preview changes. Not part of the regression: it needs a quiet computer.
// Usage: node e2e/smoothness.mjs project.json media-folder [media-folder]
import { readdirSync } from 'node:fs'
import { editorUrl, launch } from './helpers.mjs'
const [project, ...folders] = process.argv.slice(2)
const files = folders.flatMap((f) =>
  readdirSync(f)
    .filter((n) => !n.startsWith('.'))
    .map((n) => f + '/' + n),
)
const { browser, page, byName, idle } = await launch()
try {
  await page.goto(editorUrl)
  await idle()
  await byName('Open project').click()
  await page.locator('dialog input[type=file]').setInputFiles(project)
  await page.locator('dialog').waitFor({ state: 'detached' })
  await idle()
  await page.getByLabel('Import media files').setInputFiles(files)
  await idle()
  await page.keyboard.press('Home')
  await page.waitForTimeout(1500)
  await page.evaluate(() => {
    const canvas = document.querySelector('.picture canvas'),
      ctx = canvas.getContext('2d')
    const list = (window.changes = [])
    window.raf = []
    let last = ''
    const look = () => {
      const now = performance.now()
      window.raf.push(now)
      let key = ''
      for (const y of [0.3, 0.5, 0.7])
        key += ctx
          .getImageData(0, Math.round(canvas.height * y), canvas.width, 1)
          .data.reduce((s, v, i) => (s * 31 + v * (i % 7)) | 0, 0)
      if (key !== last) list.push(now)
      last = key
      requestAnimationFrame(look)
    }
    look()
  })
  const time = () => page.getByTestId('time').textContent()
  await page.evaluate(() => document.activeElement?.blur())
  const start = Date.now()
  await page.keyboard.press('Space')
  await page.waitForTimeout(21000)
  const end = await time()
  const wall = (Date.now() - start) / 1000
  const [changes, raf] = await page.evaluate(() => [window.changes, window.raf])
  const gaps = (l) =>
    l
      .slice(1)
      .map((v, i) => v - l[i])
      .sort((a, b) => b - a)
  const g = gaps(changes),
    r = gaps(raf)
  console.log(
    JSON.stringify({
      wall,
      end,
      pictures: changes.length,
      longestStills: g.slice(0, 12).map(Math.round),
      stillOver100ms: g.filter((v) => v > 100).length,
      busyOver50ms: r.filter((v) => v > 50).length,
      longestBusy: Math.round(r[0]),
    }),
  )
} finally {
  await browser.close()
}
