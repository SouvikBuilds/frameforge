// Build a local, isolated browser test page for environments that cannot spawn Playwright.
import { readFileSync, writeFileSync } from 'node:fs'
import { generate, fixture, dir } from './fixture.mjs'
generate()
const app = readFileSync('../FrameForge.html', 'utf8')
if (!app.includes('frameforge-local')) throw Error('Test storage namespace missing')
const test = readFileSync('e2e/check-browser.js', 'utf8')
const bytes = readFileSync(fixture)
const html = app
  .replaceAll('frameforge-local', 'frameforge-tests-v1')
  .replaceAll('frameforge-media', 'frameforge-test-media')
  .replace(
    '</body>',
    () =>
      '<output id="log" style="position:fixed;bottom:0;left:0;right:0;max-height:100px;overflow:auto;z-index:50;background:#111;color:white;padding:6px;font:13px monospace"></output><script type="module">' +
      'const fixtureBytes=new Uint8Array([' +
      bytes.join(',') +
      ']);' +
      test +
      '</script></body>',
  )
writeFileSync(dir + '/workflow.html', html)
