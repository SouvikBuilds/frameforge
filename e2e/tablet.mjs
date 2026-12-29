// Tablet sizes with touch: every control can be reached, and fingers can scroll, select, move and trim.
import { strict as assert } from 'node:assert'
import { fixture, generate } from './fixture.mjs'
import { editorUrl, launch } from './helpers.mjs'
generate()
const sizes = [
  [1180, 820],
  [1024, 768],
  [820, 1180],
  [744, 1133],
]
const { browser } = await launch()
const report = []
try {
  for (const [width, height] of sizes) {
    const context = await browser.newContext({ viewport: { width, height }, hasTouch: true, isMobile: true })
    const page = await context.newPage()
    page.setDefaultTimeout(15000)
    const byName = (name) => page.getByRole('button', { name, exact: true })
    const idle = () => page.locator('.busy').waitFor({ state: 'hidden' })
    const at = width + '×' + height
    await page.goto(editorUrl)
    await idle()
    await page.getByLabel('Import media files').setInputFiles(fixture)
    await idle()
    await byName('Add to timeline · fixture.mp4').tap()
    const clip = page.locator('[data-clip]').first()
    await clip.waitFor()
    const hidden = await page.evaluate(() => {
      const scrolls = (e) =>
        e && (/auto|scroll/.test(getComputedStyle(e).overflowY) || scrolls(e.parentElement))
      return [...document.querySelectorAll('.editor button, .editor select, .editor input')]
        .filter((e) => e.getBoundingClientRect().width && !scrolls(e.parentElement.closest('.editor *')))
        .filter((e) => {
          const box = e.getBoundingClientRect()
          const top = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)
          return !top || !(e.contains(top) || top.contains(e)) || box.right > innerWidth + 1
        })
        .map((e) => e.title || e.getAttribute('aria-label') || e.textContent)
    })
    assert.deepEqual(hidden, [], at + ' hides controls')
    const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
    assert.equal(wide, 0, at + ' scrolls sideways')

    const session = await context.newCDPSession(page)
    const drag = async (x, y, by) => {
      const send = (type, touchPoints) => session.send('Input.dispatchTouchEvent', { type, touchPoints })
      await send('touchStart', [{ x, y }])
      for (let i = 1; i <= 10; i++) {
        await send('touchMove', [{ x: x + (by * i) / 10, y }])
        await page.waitForTimeout(16)
      }
      await send('touchEnd', [])
      await page.waitForTimeout(500)
    }
    const middle = (box) => [box.x + box.width / 2, box.y + box.height / 2]
    const before = await clip.boundingBox()
    await drag(...middle(await page.locator('.edge.right').first().boundingBox()), -40)
    const trimmed = await clip.boundingBox()
    await drag(...middle(trimmed), 60)
    const moved = await clip.boundingBox()
    const change = { trim: trimmed.width - before.width, move: moved.x - trimmed.x }
    assert.ok(change.trim < -30 && change.move > 45, at + ' ' + JSON.stringify(change))

    for (let i = 0; i < 5; i++) await byName('Zoom in (+)').tap()
    const tracks = await page.locator('.tracks').boundingBox()
    const low = tracks.y + tracks.height - 14
    const scrolled = () => page.evaluate(() => document.querySelector('.tracks').scrollLeft)
    const time = () => page.getByTestId('time').textContent()
    const active = () => page.locator('.clip.active').count()
    await page.touchscreen.tap(tracks.x + 200, low)
    await page.waitForTimeout(300)
    assert.equal(await active(), 0, at + ' tap beside a clip')
    const [still, left] = [await time(), await scrolled()]
    // Across the clip, which is not selected now.
    const { y } = await clip.boundingBox()
    await drag(tracks.x + tracks.width - 40, y + 30, -150)
    const pan = (await scrolled()) - left
    assert.ok(pan > 80, at + ' pan ' + pan)
    assert.deepEqual([await time(), await active()], [still, 0], at + ' a swipe changed something')
    // Inside the clip, away from the handle at its start.
    const inside = Math.max(tracks.x, (await clip.boundingBox()).x) + 90
    assert.ok(inside < tracks.x + tracks.width - 20, at + ' the clip is out of view')
    await page.touchscreen.tap(inside, y + 30)
    await page.waitForTimeout(300)
    assert.equal(await active(), 1, at + ' tap on a clip')
    assert.notEqual(await time(), still)
    report.push({ at, trim: Math.round(change.trim), move: Math.round(change.move), pan: Math.round(pan) })
    await context.close()
  }
  console.log(JSON.stringify(report))
} finally {
  await browser.close()
}
