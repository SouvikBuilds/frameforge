// Two sources whose brightness encodes the frame number, so each blended frame has one expected value.
import { execFileSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { dir } from './fixture.mjs'
mkdirSync(dir, { recursive: true })
const make = (luma, hz, out) =>
  execFileSync('ffmpeg', [
    ...'-loglevel error -y -f lavfi -i color=gray:size=480x270:rate=24:duration=3 -f lavfi -i'.split(' '),
    'sine=frequency=' + hz + ':sample_rate=48000:duration=3',
    '-vf',
    "format=yuv420p,geq=lum='" + luma + "':cb=128:cr=128",
    ...'-c:v libx264 -crf 8 -colorspace bt709 -color_primaries bt709 -color_trc bt709 -c:a aac'.split(' '),
    out,
  ])
/** Creates both sources and returns their paths. */
export function generatePair(name) {
  const files = [dir + '/' + name + '-a.mp4', dir + '/' + name + '-b.mp4']
  make('30+N', 500, files[0])
  make('220-N', 1200, files[1])
  return files
}
const grey = (luma) => ((luma - 16) * 255) / 219
/** A runs to 2 s, both blend until 3 s, then B continues with its frame 24. */
export function expected(frame) {
  const first = grey(30 + frame),
    second = grey(220 - (frame - 48))
  if (frame < 48) return first
  if (frame >= 72) return second
  const progress = (frame - 48) / 24
  return first * (1 - progress) + second * progress
}
