// Shapes, pictures, masks and color styles, measured in preview and in exported files.
import { strict as assert } from 'node:assert'
import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dir } from './fixture.mjs'
import { editorUrl, exportFile, frames, labelled, launch, shot } from './helpers.mjs'
mkdirSync(dir, { recursive: true })
const [W, H] = [480, 270]
const ffmpeg = (args, out) => execFileSync('ffmpeg', ['-loglevel', 'error', '-y', ...args, out])
const source = dir + '/elements-source.mp4',
  logo = dir + '/elements-logo.png',
  table = dir + '/swap.cube'
ffmpeg(
  [
    ...'-f lavfi -i color=0x3264a0:size=480x270:rate=24:duration=1 -vf'.split(' '),
    labelled,
    ...'-c:v libx264 -crf 4'.split(' '),
  ],
  source,
)
// Red with a transparent left half.
ffmpeg(
  [
    '-f',
    'lavfi',
    '-i',
    'color=red:size=200x100',
    '-vf',
    "format=rgba,geq=r=220:g=20:b=20:a='255*gte(X,100)'",
    '-frames:v',
    '1',
  ],
  logo,
)
const steps = [0, 1]
writeFileSync(
  table,
  'LUT_3D_SIZE 2\n' +
    steps.flatMap((b) => steps.flatMap((g) => steps.map((r) => [b, g, r].join(' ')))).join('\n') +
    '\n',
)
const app = await launch()
const { browser, page, byName, idle } = app
const at = (image, x, y) => [...image.subarray((y * W + x) * 3, (y * W + x) * 3 + 3)]
const near = (a, b, limit = 8) => a.every((v, i) => Math.abs(v - b[i]) <= limit)
const count = (image, test) => {
  let n = 0
  for (let i = 0; i < image.length; i += 3) n += test(image[i], image[i + 1], image[i + 2])
  return n
}
const report = {}
try {
  const both = async (name, frame = 12) => {
    const file = dir + '/elements-' + name + '.mp4'
    await exportFile(app, 'MP4 · H.264', file)
    return { preview: await shot(page, frame), file: frames(file, W, H)[frame] }
  }
  const each = (images, check) => Object.entries(images).forEach(([kind, image]) => check(image, kind))
  const slide = async (label, value) => {
    const field = page.getByRole('slider', { name: label, exact: true })
    await field.fill(String(value))
    await field.blur()
  }
  await page.goto(editorUrl)
  await idle()
  await page.getByLabel('Import media files').setInputFiles([source, logo, table])
  await idle()
  await byName('Add to timeline · elements-source.mp4').click()
  const plain = await both('plain')
  const base = at(plain.preview, 240, 135)

  // A mask leaves only its shape. The canvas behind it is black.
  await page.getByLabel('Mask shape').selectOption('ellipse')
  each(await both('mask'), (image, kind) => {
    const shown = count(image, (r, g, b) => b > 80)
    // An oval of 60 by 80 percent.
    const wanted = (Math.PI / 4) * 0.6 * W * 0.8 * H
    report['mask ' + kind] = +(shown / wanted).toFixed(3)
    assert.ok(Math.abs(shown / wanted - 1) < 0.03, kind + ' mask ' + shown + ', not ' + wanted)
    assert.ok(near(at(image, 240, 135), base) && Math.max(...at(image, 10, 10)) < 16)
  })
  await page.getByLabel('Hide the inside instead').check()
  each(await both('inverted'), (image) =>
    assert.ok(Math.max(...at(image, 240, 135)) < 16 && near(at(image, 10, 10), base)),
  )
  await page.getByLabel('Hide the inside instead').uncheck()
  await slide('Soft edge', 40)
  each(await both('soft'), (image, kind) => {
    // From the middle to the edge the picture fades step by step.
    const row = [240, 330, 370, 400, 440].map((x) => at(image, x, 135)[2])
    report['soft ' + kind] = row
    assert.ok(row.every((v, i) => !i || v <= row[i - 1] + 2) && row[0] > 100 && row[4] < 60, String(row))
  })
  await page.getByLabel('Mask shape').selectOption('')

  // An imported table that swaps red and blue, then half of it.
  await page.getByLabel('Color style').selectOption({ label: 'swap' })
  const swapped = [base[2], base[1], base[0]]
  each(await both('lut'), (image, kind) => {
    report['lut ' + kind] = at(image, 240, 135)
    assert.ok(near(at(image, 240, 135), swapped), kind + ' ' + at(image, 240, 135) + ', not ' + swapped)
  })
  await slide('Style strength', 50)
  each(await both('half'), (image) =>
    assert.ok(
      near(
        at(image, 240, 135),
        base.map((v, i) => (v + swapped[i]) / 2),
      ),
    ),
  )
  await page.getByLabel('Color style').selectOption({ label: 'Teal & orange' })
  await slide('Style strength', 100)
  const styled = await both('style')
  assert.ok(near(at(styled.preview, 240, 135), at(styled.file, 240, 135), 6))
  assert.ok(!near(at(styled.preview, 240, 135), base, 12))
  await byName('Reset color').click()

  // A shape with an exact size, then a picture with a transparent half.
  await byName('Shapes and stickers').click()
  await byName('Add rectangle').click()
  await page.getByLabel('Entrance', { exact: true }).selectOption('none')
  await page.getByLabel('Exit', { exact: true }).selectOption('none')
  await page.getByLabel('Color', { exact: true }).fill('#00ff00')
  const number = async (label, value) => {
    const field = page.getByRole('spinbutton', { name: label, exact: true })
    await field.fill(String(value))
    await field.press('Enter')
    await field.blur()
  }
  await number('Shape width', 100)
  await number('Shape height', 50)
  await page.screenshot({ path: dir + '/elements-ui.png' })
  each(await both('shape'), (image, kind) => {
    const green = count(image, (r, g, b) => g > 180 && r < 90 && b < 90)
    report['shape ' + kind] = green
    assert.ok(Math.abs(green - 5000) < 260, kind + ' ' + green)
  })
  await byName('Delete clip (Backspace)').click()
  await page.keyboard.press('Home')
  await byName('Add to timeline · elements-logo.png').click()
  await page.getByLabel('Entrance', { exact: true }).selectOption('none')
  each(await both('picture'), (image, kind) => {
    const red = count(image, (r, g, b) => r > 180 && g < 70 && b < 70)
    report['picture ' + kind] = red
    // Fitted to half the height: 240 by 120, of which the right half is opaque.
    assert.ok(Math.abs(red - 120 * 120 * (0.5 / (120 / 135)) ** 0) < 4200, kind + ' ' + red)
    assert.ok(near(at(image, 200, 135), base) && at(image, 270, 135)[0] > 180)
  })
  for (const name of ['heart', 'star', 'arrow']) {
    await byName('Shapes and stickers').click()
    await byName('Add ' + name).click()
  }
  await byName('Shapes and stickers').click()
  await page.screenshot({ path: dir + '/elements-picker.png' })
  await byName('Add sticker 🔥').click()
  await byName('Save project (⌘/Ctrl S)').click()
  await page.getByText('Saved locally').waitFor({ state: 'attached' })
  // Chrome moves a canvas from the graphics card to the processor after a few reads, and the two round
  // edges a little differently. Compare after that has happened.
  const settled = async () => {
    for (let i = 0; i < 3; i++) await shot(page, 12)
    return shot(page, 12)
  }
  const before = await settled()
  await page.reload()
  await idle()
  assert.ok(before.equals(await settled()), 'The picture changed after a reload')
  await byName('Color scopes').click()
  await page.waitForTimeout(300)
  await page.screenshot({ path: dir + '/scopes-ui.png' })
  const lit = await page.evaluate(() =>
    [...document.querySelectorAll('.scopes canvas')].map((c) => {
      const { data } = c.getContext('2d').getImageData(0, 0, c.width, c.height)
      return data.filter((v, i) => i % 4 !== 3 && v > 20).length
    }),
  )
  assert.ok(
    lit.every((n) => n > 50),
    'Scopes are empty: ' + lit,
  )
  console.log(JSON.stringify(report))
} finally {
  await browser.close()
}
