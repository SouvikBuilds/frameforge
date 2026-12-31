/* global fixtureBytes */
const status = document.getElementById('log')
const find = (selector) => document.querySelector(selector)
const button = (name) =>
  Array.from(document.querySelectorAll('button')).find(
    (b) => (b.getAttribute('aria-label') || b.textContent).trim() === name && !b.disabled,
  )
const message = (txt) => {
  status.textContent += ' • ' + txt
  status.scrollTop = status.scrollHeight
}
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
async function wait(read, what, timeout = 12500) {
  const start = performance.now()
  while (!read()) {
    const error = find('[role=alert]')?.textContent
    if (error || performance.now() - start > timeout) throw Error(what + ' ' + (error || 'timeout'))
    await sleep(45)
  }
  return read()
}
const click = async (name) => {
  ;(await wait(() => button(name), name)).click()
  await sleep(80)
}
const key = (k) => window.dispatchEvent(new KeyboardEvent('keydown', { key: k }))
const clips = () => document.querySelectorAll('[data-clip]').length
const tc = () => find('[data-testid=time] b').textContent
const change = (element, text) => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(element, text)
  element.dispatchEvent(new Event('input', { bubbles: true }))
}
async function verify() {
  await wait(() => find('.editor') && !find('.busy'), 'boot')
  message('startup ' + Math.round(performance.now()) + 'ms')
  if (location.hash !== '#restore') {
    await click('New project')
    change(find('dialog input'), 'FrameForge checked')
    await click('Create project')
    await wait(() => !find('.busy'), 'project')
    const dt = new DataTransfer()
    dt.items.add(new File([fixtureBytes], 'fixture.mp4', { type: 'video/mp4' }))
    const input = find('input[aria-label="Import media files"]')
    input.files = dt.files
    input.dispatchEvent(new Event('change', { bubbles: true }))
    await click('Add to timeline · fixture.mp4')
    await wait(() => clips() === 1, 'import')
    message('video imported')
    const ctx = find('canvas').getContext('2d')
    await wait(
      () => ctx.getImageData(120, 110, 6, 6).data.some((v, i) => i % 4 !== 3 && v > 25),
      'preview pixels',
    )
    message('preview pixels')
    // Autoplay policies allow muted playback without a gesture.
    await click('Mute Video 1')
    await click('Play (Space)')
    await wait(() => tc() !== '00:00:00:00', 'playback')
    await click('Pause (Space)')
    message('play and pause ' + tc())
    await click('Unmute Video 1')
    key('Home')
    await click('Next frame (→)')
    if (tc() !== '00:00:00:01') throw Error('frame step ' + tc())
    const field = find('#inUs')
    field.focus()
    change(field, '0.5')
    field.blur()
    await wait(() => find('[data-testid=time]').textContent.includes('00:00:03:12'), 'trim')
    key('Home')
    for (let i = 0; i < 24; i++) key('ArrowRight')
    await click('Split at playhead (S)')
    if (clips() !== 2) throw Error('split')
    await click('Delete clip (Backspace)')
    if (clips() !== 1) throw Error('delete')
    await click('Undo (⌘/Ctrl Z)')
    if (clips() !== 2) throw Error('undo')
    await click('Save project (⌘/Ctrl S)')
    await wait(() => find('.save-state').textContent === 'Saved locally', 'persistence')
    sessionStorage.setItem('checklog', status.textContent)
    location.hash = 'restore'
    location.reload()
    return
  }
  message(sessionStorage.getItem('checklog') || '')
  await wait(() => clips() === 2, 'restore')
  message('step trim split delete undo restore passed')
  await click('Export')
  await click('Start export')
  await click('Cancel export')
  await click('Export')
  await wait(() => button('Start export'), 'codec')
  message(find('select[aria-label=Format]').selectedOptions[0].textContent)
  const start = performance.now()
  await click('Start export')
  await wait(() => button('Download video'), 'export', 40000)
  message('cancel + encode + validate ' + Math.round(performance.now() - start) + 'ms')
  if (new URLSearchParams(location.search).has('webm')) {
    await click('Done')
    await click('Export')
    await wait(() => button('Start export'), 'WebM codecs')
    const formats = find('select[aria-label=Format]')
    const vp9 = Array.from(formats.options).findIndex((o) => o.textContent.includes('VP9'))
    if (vp9 < 0) throw Error('VP9 not supported')
    formats.selectedIndex = vp9
    formats.dispatchEvent(new Event('change', { bubbles: true }))
    await sleep(70)
    message(formats.selectedOptions[0].textContent)
    await click('Start export')
    await wait(() => button('Download video'), 'WebM export', 40000)
  }
  await click('Download video')
  await click('Done')
  message('PASS')
  location.hash = 'complete'
}
verify().catch((e) => message('FAILED ' + e.message))
