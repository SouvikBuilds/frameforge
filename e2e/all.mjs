// Each suite has its own browser profile and output files, so four of them run side by side.
import { spawn } from 'node:child_process'
import { generate } from './fixture.mjs'
generate()
const suites = [
  'workflow',
  'uhd',
  'multitrack',
  'migration',
  'gaps',
  'titles',
  'subtitles',
  'audio',
  'dissolve',
  'storage',
  'quotes',
  'effects',
  'library',
  'sfx',
  'precision',
  'keyframes',
  'blend',
  'speed',
  'elements',
  'sound-tools',
  'video-tools',
  'retime',
  'offline',
  'tablet',
]
const run = (name) =>
  new Promise((resolve) => {
    const child = spawn(process.execPath, ['e2e/' + name + '.mjs'])
    let log = ''
    child.stdout.on('data', (d) => (log += d))
    child.stderr.on('data', (d) => (log += d))
    child.on('close', (code) => {
      console.log((code ? 'FAIL ' : 'PASS ') + name + '\n' + log)
      resolve(code)
    })
  })
const waiting = suites.values()
let failed = 0
const lane = async () => {
  for (const name of waiting) if (await run(name)) failed++
}
await Promise.all(Array.from({ length: 4 }, lane))
process.exit(failed ? 1 : 0)
