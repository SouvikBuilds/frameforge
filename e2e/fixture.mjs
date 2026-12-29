import { mkdirSync, renameSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
export const dir = '.test-results'
export const fixture = dir + '/fixture.mp4'
export function generate() {
  mkdirSync(dir, { recursive: true })
  // Suites run in parallel. Replace the file in one step so no reader sees a partial one.
  const partial = dir + '/fixture-' + process.pid + '.mp4'
  execFileSync('ffmpeg', [
    '-loglevel',
    'error',
    '-y',
    '-f',
    'lavfi',
    '-i',
    'testsrc2=size=480x270:rate=24:duration=4',
    '-f',
    'lavfi',
    '-i',
    'sine=frequency=500:sample_rate=44100:duration=4',
    '-c:v',
    'libx264',
    '-crf',
    '28',
    '-pix_fmt',
    'yuv420p',
    '-g',
    '24',
    '-c:a',
    'aac',
    '-movflags',
    '+faststart',
    partial,
  ])
  renameSync(partial, fixture)
}

if (process.argv[1]?.endsWith('/fixture.mjs')) generate()
