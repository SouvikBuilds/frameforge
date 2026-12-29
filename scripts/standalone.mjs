import { readFileSync as read, writeFileSync as write } from 'node:fs'
const site = read('.standalone/index.html', 'utf8')
const inline = site
  .replace(
    /<script [^>]*src="([^"]+)"[^>]*><\/script>/g,
    (_, url) =>
      '<script type="module">' +
      read('.standalone/' + url, 'utf8').replace(/<\/script/gi, '<\\/script') +
      '</script>',
  )
  .replace(
    /<link [^>]*href="([^"]+\.css)"[^>]*>/g,
    (_, url) => '<style>' + read('.standalone/' + url, 'utf8') + '</style>',
  )
const notices = read('public/third-party-notices.txt', 'utf8')
  .replaceAll('&', '&amp;')
  .replaceAll('<', '&lt;')
if (!inline.includes('<script type="module">') || /\.\/assets\/|assets\/[^"']+\.woff2/.test(inline))
  throw Error('Standalone build still references external scripts.')
write(
  '../FrameForge.html',
  inline.replace('</body>', () => '<template id="licenses">' + notices + '</template></body>'),
)
