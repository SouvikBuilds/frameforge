import { readFileSync as read, writeFileSync as write, mkdirSync } from 'node:fs'
const packages = [
  'react',
  'react-dom',
  'scheduler',
  'immer',
  'lucide-react',
  'mediabunny',
  'zod',
  'zustand',
  'tailwindcss',
  '@fontsource/anton',
  '@fontsource/hind-siliguri',
  '@fontsource/montserrat',
  '@fontsource/playfair-display',
]
const notes = packages.map((name) => {
  const path = 'node_modules/' + name + '/'
  const { version } = JSON.parse(read(path + 'package.json', 'utf8'))
  return (
    name +
    ' ' +
    version +
    '\nhttps://registry.npmjs.org/' +
    name +
    '/-/' +
    name.split('/').at(-1) +
    '-' +
    version +
    '.tgz\n\n' +
    read(path + 'LICENSE', 'utf8')
  )
})
mkdirSync('public', { recursive: true })
write(
  'public/third-party-notices.txt',
  'FrameForge • runtime dependency notices\nUnmodified package sources are available at the listed versioned URLs.\n\n' +
    notes.join('\n\n'),
)
