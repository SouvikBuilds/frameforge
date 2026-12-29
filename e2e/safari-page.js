/* global server */
// Runs inside the tested page: builds one composition, exports it and sends the files back.
const find = (selector) => document.querySelector(selector)
const button = (name) =>
  Array.from(document.querySelectorAll('button')).find(
    (b) => (b.getAttribute('aria-label') || b.textContent).trim() === name && !b.disabled,
  )
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const send = (path, body) => fetch(server + path, { method: 'POST', body, mode: 'no-cors' })
async function wait(read, what, timeout = 12000) {
  const start = performance.now()
  while (!read()) {
    const error = find('[role=alert]')?.textContent
    if (error || performance.now() - start > timeout) throw Error(what + ': ' + (error || 'timeout'))
    await sleep(40)
  }
  return read()
}
const click = async (name) => {
  ;(await wait(() => button(name), name)).click()
  await sleep(120)
}
const change = (element, value) => {
  const type =
    { TEXTAREA: HTMLTextAreaElement, SELECT: HTMLSelectElement }[element.tagName] || HTMLInputElement
  Object.getOwnPropertyDescriptor(type.prototype, 'value').set.call(element, value)
  element.dispatchEvent(new Event(element.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }))
}
// Downloads go to the test server, not to the user's Downloads folder.
const press = HTMLAnchorElement.prototype.click
let saved = null
HTMLAnchorElement.prototype.click = function () {
  if (!this.download) return press.call(this)
  const { href } = this
  saved = fetch(href).then((r) => r.blob())
}
const exportAs = async (codec) => {
  await click('Export')
  await wait(() => button('Start export'), 'codecs')
  const formats = await wait(() => find('select[aria-label=Format]'), 'formats')
  const option = Array.from(formats.options).find((o) => o.textContent.includes(codec))
  if (!option) {
    const offered = Array.from(formats.options).map((o) => o.textContent)
    button('Close').click()
    await sleep(100)
    return 'not offered, only ' + offered
  }
  change(formats, option.value)
  await sleep(80)
  await click('Start export')
  await click.call(null, await wait(() => button('Download video') && 'Download video', codec, 40000))
  await send('/file/' + codec.replace(/\W/g, ''), await saved)
  await click('Done')
  return 'exported'
}
async function run() {
  await wait(() => find('.editor') && !find('.busy'), 'boot')
  const transfer = new DataTransfer()
  for (const name of ['a.mp4', 'b.mp4', 'music.wav']) {
    const response = await fetch(server + '/media/' + name)
    const type = name.endsWith('wav') ? 'audio/wav' : 'video/mp4'
    transfer.items.add(new File([await response.arrayBuffer()], name, { type }))
  }
  const input = find('input[aria-label="Import media files"]')
  input.files = transfer.files
  input.dispatchEvent(new Event('change', { bubbles: true }))
  await wait(() => button('Add to timeline · music.wav') && !find('.busy'), 'import')
  await click('Add to timeline · a.mp4')
  await click('Add to timeline · b.mp4')
  await click('Add cross-dissolve')
  await wait(() => find('[data-testid=time]').textContent.includes('00:00:05:00'), 'dissolve')
  change(await wait(() => find('#filter'), 'filter'), 'Faded')
  await sleep(80)
  await click('Use on all video clips')
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home' }))
  await click('Add to timeline · music.wav')
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home' }))
  await click('Add title at playhead (T)')
  change(await wait(() => find('.title-text'), 'title'), 'KEEP GOING')
  await sleep(80)
  change(find('#font'), 'anton')
  await sleep(80)
  change(find('input[aria-label=Shadow]'), '100')
  await sleep(80)
  const result = {}
  for (const codec of ['H.264', 'VP9'])
    result[codec] = await exportAs(codec).catch((e) => {
      const failed = 'FAILED ' + e.message
      return failed
    })
  return result
}
run()
  .catch((e) => ({ failed: e.message }))
  .then((result) => send('/done', JSON.stringify({ ...result, agent: navigator.userAgent })))
