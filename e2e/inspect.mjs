import { execFileSync } from 'node:child_process'
import { strict as assert } from 'node:assert'
import { fixture } from './fixture.mjs'

// Compare downsampled luma with every frame of the short, generated source.
// Test code only. The editor never decodes a full movie into RAM.
function luma(file) {
  const size = 96 * 54
  const bytes = execFileSync(
    'ffmpeg',
    ['-v', 'error', '-xerror', '-i', file, '-vf', 'scale=96:54', '-f', 'rawvideo', '-pix_fmt', 'gray', '-'],
    { maxBuffer: 5000000 },
  )
  return Array.from({ length: bytes.length / size }, (_, i) => bytes.subarray(i * size, (i + 1) * size))
}
export function inspect(file) {
  const info = JSON.parse(
    execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', file], {
      encoding: 'utf8',
    }),
  )
  const video = info.streams.find((s) => s.codec_type === 'video'),
    audio = info.streams.find((s) => s.codec_type === 'audio')
  assert.equal(video.width, 480)
  assert.equal(video.height, 270)
  assert.equal(audio.channels, 2)
  assert.equal(audio.sample_rate, '48000')
  assert.ok(Math.abs(Number(info.format.duration) - 3.5) < 0.12)
  assert.ok(['h264', 'vp8', 'vp9'].includes(video.codec_name))
  assert.equal(audio.codec_name, video.codec_name === 'h264' ? 'aac' : 'opus')
  execFileSync('ffmpeg', ['-v', 'error', '-xerror', '-i', file, '-f', 'null', '-'])
  const pcm = execFileSync('ffmpeg', [
    '-v',
    'error',
    '-i',
    file,
    '-vn',
    '-ar',
    '48000',
    '-ac',
    '1',
    '-f',
    's16le',
    '-',
  ])
  const audioSamples = new Int16Array(pcm.buffer, pcm.byteOffset, pcm.length / 2)
  const rms = Math.sqrt(audioSamples.reduce((sum, s) => sum + s * s, 0) / audioSamples.length)
  assert.ok(rms > 100, 'Export is silent')
  const input = luma(fixture),
    output = luma(file)
  assert.equal(output.length, 84)
  for (const [i, pixels] of output.entries()) {
    const delta = input.map((frame) => frame.reduce((sum, value, n) => sum + Math.abs(value - pixels[n]), 0))
    assert.equal(delta.indexOf(Math.min(...delta)), i + 12, 'Wrong source frame at output frame ' + i)
  }
  return {
    video: video.codec_name,
    audio: audio.codec_name,
    matchedFrames: output.length,
    seconds: info.format.duration,
    bytes: info.format.size,
  }
}
if (process.argv[1]?.endsWith('/inspect.mjs')) console.log(inspect(process.argv[2]))
