// Color, movement and title styles, measured in preview and in exported files.
import { strict as assert } from 'node:assert'
import { execFileSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { dir } from './fixture.mjs'
import { editorUrl, exportFile, frames, launch } from './helpers.mjs'
mkdirSync(dir, { recursive: true })
const [W, H] = [480, 270]
const source = dir + '/effects-source.mp4'
// Orange in one corner shows a flipped picture. The white box in the middle shows movement.
execFileSync('ffmpeg', [
  ...'-loglevel error -y -f lavfi -i color=0x64788c:size=480x270:rate=24:duration=2 -vf'.split(' '),
  'drawbox=0:0:100:60:0xc87828:fill,drawbox=180:100:120:70:white:fill,scale=out_color_matrix=bt709,format=yuv420p',
  ...'-c:v libx264 -crf 4 -colorspace bt709 -color_primaries bt709 -color_trc bt709 -color_range tv'.split(
    ' ',
  ),
  source,
])
const app = await launch()
const { browser, page, byName, idle } = app
const at = (image, x, y) => [...image.subarray((y * W + x) * 3, (y * W + x) * 3 + 3)]
/** The color formula, restated for one pixel. */
function graded(
  [r, g, b],
  x,
  y,
  { brightness = 0, contrast = 0, saturation = 0, warmth = 0, fade = 0, vignette = 0 },
) {
  let c = [r, g, b].map((v) => ((v / 255) * 2 ** brightness - 0.5) * (1 + contrast) + 0.5)
  const luma = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
  c = c.map((v) => luma + (v - luma) * (1 + saturation))
  c = [c[0] * (1 + 0.2 * warmth), c[1], c[2] * (1 - 0.2 * warmth)]
  const d = Math.hypot((x + 0.5) / W - 0.5, (y + 0.5) / H - 0.5) * Math.SQRT2
  const s = Math.min(1, Math.max(0, (d - 0.4) / 0.6))
  const edge = 1 - vignette * s * s * (3 - 2 * s)
  return c.map((v) => (Math.min(1, Math.max(0, v)) * (1 - 0.25 * fade) + 0.15 * fade) * edge * 255)
}
const difference = (a, b) => a.reduce((sum, v, i) => sum + Math.abs(v - b[i]), 0) / a.length
/** Width of the white box on the middle row. */
const boxWidth = (image) =>
  Array.from({ length: W }, (_, x) => at(image, x, 135)).filter((c) => Math.min(...c) > 200).length
const count = (image, test) => {
  let n = 0
  for (let i = 0; i < image.length; i += 3) n += test(image[i], image[i + 1], image[i + 2])
  return n
}
try {
  const shot = async (frame) => {
    // Shortcuts are off while a field has the focus.
    await page.evaluate(() => document.activeElement?.blur())
    await page.keyboard.press('Home')
    for (let i = 0; i < frame; i++) await page.keyboard.press('ArrowRight')
    await page.waitForTimeout(150)
    return Buffer.from(
      await page.evaluate(() => {
        const c = document.querySelector('.picture canvas')
        const { data } = c.getContext('2d').getImageData(0, 0, c.width, c.height)
        return Array.from(data).filter((_, i) => i % 4 !== 3)
      }),
    )
  }
  const exported = async (name) => {
    const file = dir + '/effects-' + name + '.mp4'
    await exportFile(app, 'MP4 · H.264', file)
    const list = frames(file, W, H)
    assert.equal(list.length, 48)
    return list
  }
  const number = async (label, value) => {
    const field = page.getByRole('spinbutton', { name: label, exact: true })
    await field.fill(String(value))
    await field.press('Enter')
    await field.blur()
  }
  const slide = async (label, value) => {
    await page.getByRole('slider', { name: label, exact: true }).fill(String(value))
    await page.getByRole('slider', { name: label, exact: true }).blur()
  }
  const report = {}
  await page.goto(editorUrl)
  await idle()
  await page.getByLabel('Import media files').setInputFiles(source)
  await byName('Add to timeline · effects-source.mp4').click()
  const plain = { preview: await shot(24), file: (await exported('plain'))[24] }

  // Color. Each result is compared with the formula applied to the same picture without a filter.
  const points = [
    [50, 30],
    [50, 240],
    [430, 30],
    [240, 60],
    [240, 135],
  ]
  const looks = {
    Cinematic: { brightness: -0.1, contrast: 0.2, saturation: -0.15, warmth: 0.15, vignette: 0.45 },
    Faded: { contrast: -0.1, saturation: -0.25, warmth: 0.1, fade: 0.6 },
    'Black & white': { contrast: 0.15, saturation: -1 },
  }
  report.color = {}
  for (const [name, look] of Object.entries(looks)) {
    await page.getByLabel('Filter', { exact: true }).selectOption(name)
    const results = { preview: await shot(24), file: (await exported('color'))[24] }
    report.color[name] = Object.entries(results).map(([kind, image]) => {
      const worst = Math.max(
        ...points.map(([x, y]) => difference(at(image, x, y), graded(at(plain[kind], x, y), x, y, look))),
      )
      assert.ok(worst < 4, name + ' in ' + kind + ' is off by ' + worst)
      return +worst.toFixed(1)
    })
  }
  await slide('Brightness', 40)
  assert.equal(await page.getByLabel('Filter', { exact: true }).inputValue(), '')
  const bright = await shot(24)
  await byName('Undo (⌘/Ctrl Z)').click()
  assert.equal(await page.getByLabel('Filter', { exact: true }).inputValue(), 'Black & white')
  assert.ok(at(bright, 50, 240)[0] > at(await shot(24), 50, 240)[0] + 10)
  await page.screenshot({ path: dir + '/effects-ui.png' })
  await byName('Reset color').click()

  // Movement. The box is 120 pixels wide and doubles over 48 frames.
  await page.getByLabel('Movement', { exact: true }).selectOption('Zoom in')
  await number('End zoom', 200)
  const moving = await exported('move')
  report.width = []
  for (const frame of [0, 12, 24, 47]) {
    const wanted = 120 * (1 + frame / 48),
      found = [boxWidth(await shot(frame)), boxWidth(moving[frame])]
    for (const width of found)
      assert.ok(Math.abs(width - wanted) <= 3, frame + ': ' + width + ', not ' + wanted)
    report.width.push(found)
  }
  await page.getByLabel('Movement', { exact: true }).selectOption('')

  // Title styles on one title that enters word by word.
  await page.keyboard.press('Home')
  await byName('Add title at playhead (T)').click()
  await page.getByLabel('Title text').fill('ONE TWO SIX TEN')
  await page.getByLabel('Font', { exact: true }).selectOption('anton')
  await number('Size', 50)
  await number('Position Y', 85)
  await number('Duration', 2)
  await page.getByLabel('Exit', { exact: true }).selectOption('none')
  await page.getByLabel('Entrance', { exact: true }).selectOption('words')
  await number('Entrance length', 1)
  await page.getByLabel('Color', { exact: true }).fill('#00ff00')
  const green = (r, g, b) => g > 180 && r < 110 && b < 110
  const words = await exported('words')
  report.words = [3, 9, 15, 21, 30].map((frame) => count(words[frame], green))
  for (let i = 1; i < 4; i++) assert.ok(report.words[i] > report.words[i - 1] + 100, 'Words: ' + report.words)
  assert.ok(Math.abs(count(await shot(9), green) - report.words[1]) < 0.25 * report.words[1])
  await slide('Outline', 10)
  await page.getByLabel('Outline color').fill('#ff0000')
  await slide('Background box', 100)
  await page.getByLabel('Box color').fill('#0000ff')
  const styled = { preview: await shot(30), file: (await exported('styled'))[30] }
  report.styled = Object.values(styled).map((image) => [
    count(image, green),
    count(image, (r, g, b) => r > 180 && g < 90 && b < 90),
    count(image, (r, g, b) => b > 180 && r < 90 && g < 90),
  ])
  for (const [text, outline, box] of report.styled) assert.ok(text > 1000 && outline > 1000 && box > 2000)
  report.styled[0].forEach((n, i) =>
    assert.ok(Math.abs(n - report.styled[1][i]) < 0.25 * n, String(report.styled)),
  )
  await slide('Outline', 0)
  await slide('Background box', 0)
  const lit = await shot(30)
  await slide('Shadow', 100)
  const shaded = { preview: await shot(30), file: (await exported('shadow'))[30] }
  const dark = (r, g, b) => r < 80 && g < 95 && b < 110
  report.shadow = [lit, shaded.preview, shaded.file].map((image) => count(image, dark))
  assert.ok(report.shadow[1] > report.shadow[0] + 1000 && report.shadow[2] > report.shadow[0] + 1000)

  // Everything survives a reload.
  const saved = await shot(12)
  await byName('Save project (⌘/Ctrl S)').click()
  await page.getByText('Saved locally').waitFor({ state: 'attached' })
  await page.reload()
  await idle()
  assert.ok(difference(await shot(12), saved) < 0.5)
  console.log(JSON.stringify(report))
} finally {
  await browser.close()
}
