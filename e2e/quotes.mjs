// The quote picker and bundled fonts. Quotes come from a stub unless LIVE_QUOTES is set.
import { strict as assert } from 'node:assert'
import { writeFileSync } from 'node:fs'
import { dir, generate } from './fixture.mjs'
import { editorUrl, exportFile, frames, launch } from './helpers.mjs'
generate()
const live = !!process.env.LIVE_QUOTES
const list = Array.from({ length: 60 }, (_, i) => ({
  _id: String(i),
  content: i === 59 ? 'Begin anywhere.' : 'Quote number ' + i,
  author: i === 59 ? 'Test Author' : 'Someone',
  tags: ['Wisdom'],
}))
const app = await launch()
const { browser, page, byName, idle } = app
const requests = []
page.on('request', (r) => /^https?:/.test(r.url()) && requests.push(r))
let online = false
if (!live)
  await page.route(/^https:/, (route) =>
    online
      ? route.fulfill({ json: list, headers: { 'access-control-allow-origin': '*' } })
      : route.abort('internetdisconnected'),
  )
const [width, height] = [480, 270]
/** Share of bright pixels that the preview and one exported frame have in common. */
const overlap = async (name, file, frame) => {
  const png = await page.evaluate(() => document.querySelector('.picture canvas').toDataURL())
  const path = dir + '/quotes-' + name + '.png'
  writeFileSync(path, Buffer.from(png.split(',')[1], 'base64'))
  const [shown] = frames(path, width, height),
    exported = frames(file, width, height)[frame]
  let both = 0,
    any = 0
  for (let i = 1; i < shown.length; i += 3) {
    const a = shown[i] > 128,
      b = exported[i] > 128
    both += a && b
    any += a || b
  }
  assert.ok(any > 300, name + ' is not visible')
  assert.ok(both / any > 0.8, name + ' differs: ' + both / any)
  return +(both / any).toFixed(3)
}
try {
  await page.goto(editorUrl)
  await idle()
  // The first clip sets a small canvas. Hiding its track leaves a black background.
  await page.getByLabel('Import media files').setInputFiles(dir + '/fixture.mp4')
  await byName('Add to timeline · fixture.mp4').click()
  await byName('Hide Video 1').click()
  await page.keyboard.press('Home')
  assert.equal(requests.length, 0, 'Nothing may be requested before the picker is opened')

  await byName('Add a quote').click()
  if (!live) {
    await page.getByRole('alert').filter({ hasText: 'could not be downloaded' }).waitFor()
    online = true
    await byName('Try again').click()
  }
  const choices = page.locator('.quotes > button:not([class])')
  await choices.first().waitFor()
  assert.equal(await choices.count(), 50)
  await page.screenshot({ path: dir + '/quotes-ui.png' })
  await byName('Show more').click()
  assert.ok((await choices.count()) > 50)
  await page.getByLabel('Search quotes').fill(live ? 'invincible summer' : 'begin AUTHOR')
  await page.waitForFunction(() => document.querySelectorAll('.quotes > button:not([class])').length === 1)
  await choices.first().click()
  const field = page.getByLabel('Title text')
  const text = await field.inputValue()
  assert.match(text, live ? /summer\.”\n— Albert Camus$/ : /^“Begin anywhere\.”\n— Test Author$/)
  const sent = requests.filter((r) => r.method() !== 'GET' || r.postData() || r.headers().referer)
  assert.equal(sent.length, 0)
  assert.equal(requests.length, live ? 1 : 2)

  // Every bundled font must differ from its fallback, so a font that failed to load is noticed.
  const widths = await page.evaluate(() => {
    const ctx = document.createElement('canvas').getContext('2d')
    const width = (font, sample) => {
      ctx.font = font
      return ctx.measureText(sample).width
    }
    return [
      ['700 80px "FF Montserrat"', '700 80px sans-serif', 'Keep going'],
      ['700 80px "FF Playfair"', '700 80px serif', 'Keep going'],
      ['400 80px "FF Anton"', '400 80px sans-serif', 'Keep going'],
      ['700 80px "FF Hind Bengali"', '700 80px sans-serif', 'স্বপ্ন দেখো'],
    ].map(([font, fallback, sample]) => [width(font, sample + ''), width(fallback, sample)])
  })
  for (const [own, fallback] of widths) assert.ok(Math.abs(own - fallback) > 2, own + ' / ' + fallback)

  const match = {}
  for (const [name, font, sample] of [
    ['playfair', 'playfair', null],
    ['anton', 'anton', 'KEEP GOING'],
    ['bengali', 'hind', 'স্বপ্ন দেখো,\nএগিয়ে চলো'],
  ]) {
    await page.getByLabel('Font', { exact: true }).selectOption(font)
    if (sample) await field.fill(sample)
    await field.blur()
    const size = page.getByRole('spinbutton', { name: 'Size', exact: true })
    await size.fill('44')
    await size.press('Enter')
    await size.blur()
    await page.keyboard.press('Home')
    for (let i = 0; i < 24; i++) await page.keyboard.press('ArrowRight')
    await page.waitForTimeout(200)
    const file = dir + '/quotes-' + name + '.mp4'
    await exportFile(app, 'MP4 · H.264 + AAC', file)
    match[name] = await overlap(name, file, 24)
  }
  console.log({ live, text, match, widths: widths.map((w) => w.map(Math.round)) })
} finally {
  await browser.close()
}
