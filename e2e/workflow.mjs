import { chromium } from 'playwright'
import { inspect } from './inspect.mjs'
import { strict as assert } from 'node:assert'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { dir, generate, fixture } from './fixture.mjs'
generate()
const browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || 'chrome' })
try {
  const page = await browser.newPage({ acceptDownloads: true })
  page.setDefaultTimeout(15000)
  const byName = (name) => page.getByRole('button', { name, exact: true })
  await page.goto(process.env.EDITOR_URL || pathToFileURL(resolve('../FrameForge.html')).href)
  await page.getByRole('status').waitFor({ state: 'hidden' })
  await byName('New project').click()
  await page.getByRole('dialog').getByLabel('Project name').fill('Verification')
  await byName('Create project').click()
  // Imports are ignored while a project is opening. A person is blocked by the busy overlay.
  await page.getByText('Opening project…').waitFor({ state: 'hidden' })
  await page.getByRole('dialog').waitFor({ state: 'hidden' })
  await page.getByLabel('Import media files').setInputFiles(fixture)
  await byName('Add to timeline · fixture.mp4').click()
  await byName('Play (Space)').click()
  await page.waitForFunction(
    () => document.querySelector('[data-testid=time] b')?.textContent !== '00:00:00:00',
  )
  await byName('Pause (Space)').click()
  // Changing the project rate should not change a frame offset in the 24 fps source.
  const setRate = async (fps) => {
    await byName('Sequence').click()
    await page.getByLabel('Frame rate', { exact: true }).selectOption(String(fps))
    await page.locator('[data-clip]').first().click()
  }
  await setRate(30)
  const input = page.getByLabel('Source in seconds')
  await input.fill('13f')
  await input.press('Enter')
  assert.equal(await input.inputValue(), '0.541667')
  await input.fill('1.5f')
  await input.blur()
  assert.equal(await input.inputValue(), '0.541667')
  await input.fill('0f')
  await input.press('Escape')
  assert.equal(await input.inputValue(), '0.541667')
  await setRate(24)
  await input.fill('0.5')
  await input.press('Enter')
  await page.keyboard.press('Home')
  for (let i = 0; i < 24; i++) await page.keyboard.press('ArrowRight')
  await byName('Split at playhead (S)').click()
  await page.locator('[data-clip]').nth(1).waitFor()
  await byName('Save project (⌘/Ctrl S)').click()
  await page.getByText('Saved locally').waitFor({ state: 'attached' })
  await page.reload()
  await page.locator('[data-clip]').nth(1).waitFor()
  assert.equal(await page.locator('[data-clip]').count(), 2)
  await byName('Export').click()
  await byName('Start export').click()
  await byName('Cancel export').click()
  await byName('Export').click()
  const format = await page.getByLabel('Format').evaluate((select) => select.options[0]?.text)
  await byName('Start export').click()
  const [download] = await Promise.all([page.waitForEvent('download'), byName('Download video').click()])
  const file = dir + '/' + download.suggestedFilename()
  await download.saveAs(file)
  console.log({ format, ...inspect(file) })
} finally {
  await browser.close()
}
