// Three titles, two at once. Text pixels are isolated by comparing with the same project without titles.
import { strict as assert } from 'node:assert'
import { dir, fixture, generate } from './fixture.mjs'
import { drawn, editorUrl, exportFile, frames, launch, pcm, tone } from './helpers.mjs'
generate()
const W = 480,
  H = 270
/** Pixels that a title changed, limited to rows from top to bottom. */
function mask(shown, plain, top = 0, bottom = H) {
  const out = new Set()
  for (let i = top * W; i < bottom * W; i++) {
    const d = [0, 1, 2].reduce((sum, c) => sum + Math.abs(shown[i * 3 + c] - plain[i * 3 + c]), 0)
    if (d > 120) out.add(i)
  }
  return out
}
function bounds(set) {
  assert.ok(set.size && set.size < (W * H) / 2, 'A title cannot change ' + set.size + ' pixels')
  const x = [...set].map((i) => i % W),
    y = [...set].map((i) => Math.floor(i / W))
  return { left: Math.min(...x), right: Math.max(...x), top: Math.min(...y), bottom: Math.max(...y) }
}
const overlap = (a, b) => {
  const both = [...a].filter((i) => b.has(i)).length
  return both / (a.size + b.size - both)
}
const app = await launch()
const { browser, page, byName, idle } = app
try {
  const number = async (label, value) => {
    const field = page.getByRole('spinbutton', { name: label, exact: true })
    await field.fill(String(value))
    await field.press('Enter')
  }
  const title = async ({ text, font, size, color, align, x = 0, y, start, length, enter, exit }) => {
    await page.getByLabel('Title text').fill('')
    await page.getByLabel('Title text').pressSequentially(text.split('\n')[0])
    if (text.includes('\n')) await page.getByLabel('Title text').fill(text)
    await page.getByLabel('Font').selectOption(font)
    await number('Size', size)
    await page.getByLabel('Color', { exact: true }).fill(color)
    await byName('Align ' + align).click()
    await number('Position X', x)
    await number('Position Y', y)
    await number('Duration', length)
    await number('Start', start)
    await page.getByLabel('Entrance', { exact: true }).selectOption(enter)
    await page.getByLabel('Exit', { exact: true }).selectOption(exit)
  }
  const goTo = async (frame) => {
    await page.keyboard.press('Home')
    for (let i = 0; i < frame; i++) await page.keyboard.press('ArrowRight')
    await drawn(page)
  }
  const shot = async () =>
    Buffer.from(
      await page.evaluate(() => {
        const c = document.querySelector('.picture canvas')
        const { data } = c.getContext('2d').getImageData(0, 0, c.width, c.height)
        return Array.from(data).filter((_, i) => i % 4 !== 3)
      }),
    )
  const checked = [6, 12, 15, 18, 24, 36, 53, 58, 66, 80]
  const previews = async () => {
    const list = []
    for (const frame of checked) {
      await goTo(frame)
      list.push(await shot())
    }
    return list
  }
  const toggle = async (word) => {
    await byName(word + ' Titles 1').click()
    await byName(word + ' Titles 2').click()
  }

  await page.goto(editorUrl)
  await idle()
  await page.getByLabel('Import media files').setInputFiles(fixture)
  await byName('Add to timeline · fixture.mp4').click()

  // Top, 0.5 s to 2.5 s.
  await byName('Add title at playhead (T)').click()
  const first = {
    text: 'KEEP GOING',
    font: 'impact',
    size: 40,
    color: '#ffffff',
    align: 'center',
    y: -90,
    start: 0.5,
    length: 2,
    enter: 'slide',
    exit: 'fade',
  }
  await title(first)
  // Typing is one undo step, separate from the other fields.
  await page.getByLabel('Title text').pressSequentially(' NOW')
  await byName('Undo (⌘/Ctrl Z)').click()
  assert.equal(await page.getByLabel('Title text').inputValue(), 'KEEP GOING')
  // Same track, 2.5 s to 4 s, two typed lines on the left.
  await goTo(60)
  await page.keyboard.press('t')
  await title({
    text: 'Dream big.\nStart small.',
    font: 'georgia',
    size: 30,
    color: '#101010',
    align: 'left',
    y: -40,
    start: 2.5,
    length: 1.5,
    enter: 'none',
    exit: 'zoom',
  })
  assert.equal(await page.locator('.title-clip').count(), 2)
  // Second title track with a lower title at the same time as the first.
  await byName('Add title track').click()
  await byName('Lock Titles 1').click()
  await page.locator('.ruler').click({ position: { x: 5, y: 10 } })
  await page.keyboard.press('t')
  await title({
    text: 'Every day',
    font: 'courier',
    size: 32,
    color: '#ffffff',
    align: 'right',
    y: 90,
    start: 1,
    length: 1.25,
    enter: 'none',
    exit: 'none',
  })
  await byName('Unlock Titles 1').click()
  await page.getByTestId('time').getByText('/ 00:00:04:00').waitFor()

  const mp4 = dir + '/titles.mp4',
    webm = dir + '/titles.webm',
    plainFile = dir + '/titles-hidden.mp4'
  await exportFile(app, 'MP4 · H.264 + AAC', mp4)
  await exportFile(app, 'WebM · VP9 + OPUS', webm)
  const before = await previews()
  await goTo(36)
  await page.screenshot({ path: dir + '/titles-ui.png' })
  await toggle('Hide')
  await exportFile(app, 'MP4 · H.264 + AAC', plainFile)
  const plainPreview = await previews()
  await toggle('Show')

  const plain = frames(plainFile, W, H)
  const checkExport = (file) => {
    const output = frames(file, W, H)
    assert.equal(output.length, 96)
    const count = (i, top, bottom) => mask(output[i], plain[i], top, bottom).size
    for (let i = 0; i < 96; i++) {
      // The entrance starts from zero opacity, so its first frame is empty.
      if (i <= 12) assert.ok(count(i) < 12, 'Text before its start at ' + i + ': ' + count(i))
      if (i >= 24 && i < 48) assert.ok(count(i, 0, 90) > 1200, 'First title at ' + i)
      assert.equal(count(i, 190, H) > 300, i >= 24 && i < 54, 'Lower title at ' + i)
      if (i >= 60 && i < 84) assert.ok(count(i, 40, 160) > 500, 'Second title at ' + i)
    }
    // The slide moves up into place and the fade loses contrast before the end.
    const top = (i) => bounds(mask(output[i], plain[i], 0, 100)).top
    assert.ok(top(15) > top(30), 'Slide: ' + top(15) + ' to ' + top(30))
    assert.ok(count(59, 0, 90) < count(40, 0, 90) / 3, 'Fade out')
    const centre = bounds(mask(output[36], plain[36], 0, 100))
    assert.ok(Math.abs((centre.left + centre.right) / 2 - 240) < 4, 'Centred: ' + JSON.stringify(centre))
    const right = bounds(mask(output[36], plain[36], 190, H)),
      left = bounds(mask(output[70], plain[70], 40, 160))
    assert.ok(right.right > 445 && right.right <= 457, 'Right aligned: ' + JSON.stringify(right))
    assert.ok(left.left >= 22 && left.left < 34, 'Left aligned: ' + JSON.stringify(left))
    const samples = pcm(file)
    assert.ok(Math.abs(tone(samples, 500, 0.2, 3.8) - 0.125) < 0.005, 'Sound changed')
    return output
  }
  const output = checkExport(mp4)
  checkExport(webm)
  const compare = (shown) =>
    checked.map((frame, n) => {
      const a = mask(shown[n], plainPreview[n]),
        b = mask(output[frame], plain[frame])
      if (a.size < 100 && b.size < 100) return 1
      // Chroma compression thickens thin letters in the file, so position is checked by bounds and by
      // comparing with one-pixel shifts instead of requiring equal pixels.
      const match = +overlap(a, b).toFixed(3)
      const shifts = [1, -1, W, -W].map((d) => overlap(new Set([...a].map((i) => i + d)), b))
      const [p, q] = [bounds(a), bounds(b)]
      assert.ok(match > 0.65 && match > Math.max(...shifts), 'Preview text at ' + frame + ': ' + match)
      for (const side in p) assert.ok(Math.abs(p[side] - q[side]) <= 2, side + ' edge at frame ' + frame)
      return match
    })
  const match = compare(before)

  await byName('Save project (⌘/Ctrl S)').click()
  await page.getByText('Saved locally').waitFor({ state: 'attached' })
  await page.reload()
  await idle()
  await page.locator('.title-clip').nth(2).waitFor()
  const afterReload = compare(await previews())

  // A title dragged past the video extends the sequence, and playback runs through it.
  const lane = page.locator('.lane').nth(1)
  const box = await lane.locator('.title-clip').nth(1).boundingBox(),
    pps = box.width / 1.5
  await page.mouse.move(box.x + box.width / 2, box.y + 20)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width / 2 + 1.5 * pps, box.y + 20, { steps: 8 })
  await page.mouse.up()
  await page.getByTestId('time').getByText('/ 00:00:05:12').waitFor()
  await page.keyboard.press('Home')
  await byName('Play (Space)').click()
  const played = await page.evaluate(async () => {
    const ctx = document.querySelector('.picture canvas').getContext('2d'),
      start = performance.now()
    let lower = 0,
      ms = 0
    while (performance.now() - start < 8000) {
      await new Promise(requestAnimationFrame)
      const [, , s, f] = document.querySelector('[data-testid=time] b').textContent.split(':').map(Number)
      const at = s * 24 + f
      const { data } = ctx.getImageData(300, 210, 160, 30)
      let white = 0
      for (let i = 0; i < data.length; i += 4) if (data[i] + data[i + 1] + data[i + 2] > 740) white++
      if (at > 26 && at < 52 && white > 300) lower++
      ms = Math.round(performance.now() - start)
      if (at >= 132) return { lower, ms, end: at }
    }
    return { lower, ms }
  })
  assert.equal(played.end, 132)
  assert.ok(played.lower > 20, 'Lower title missing in playback')
  console.log({ frames: output.length, match, afterReload, played })
} finally {
  await browser.close()
}
