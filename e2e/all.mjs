// Each suite has its own browser profile and output files, so they run side by side.
import { spawn } from 'node:child_process'
import { generate } from './fixture.mjs'
generate()
const suites = [
  'workflow',
  'multitrack',
  'migration',
  'gaps',
  'titles',
  'audio',
  'dissolve',
  'storage',
  'quotes',
  'effects',
  'keyframes',
  'blend',
  'speed',
]
const codes = await Promise.all(
  suites.map(
    (name) =>
      new Promise((resolve) => {
        const child = spawn(process.execPath, ['e2e/' + name + '.mjs'])
        let log = ''
        child.stdout.on('data', (d) => (log += d))
        child.stderr.on('data', (d) => (log += d))
        child.on('close', (code) => {
          console.log((code ? 'FAIL ' : 'PASS ') + name + '\n' + log)
          resolve(code)
        })
      }),
  ),
)
process.exit(codes.some(Boolean) ? 1 : 0)
