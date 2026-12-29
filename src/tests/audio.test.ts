import { it, expect } from 'vitest'
import { sampleAt, stereo } from '../engine/audio/render'
import { frameUs } from '../engine/timeline'
it('maps mono to both output channels and interpolates fractional source positions', () => {
  const mono = new Float32Array([0, 1, -1])
  expect(stereo([mono], 0.5)).toEqual([0.5, 0.5])
  expect(stereo([mono, new Float32Array([0, 0, 1])], 1.5)).toEqual([0, 0.5])
})
it('keeps sample counts stable across repeated cuts', () => {
  const times = Array.from({ length: 61 }, (_, i) => frameUs(i, 60))
  let count = 0
  for (let i = 1; i < times.length; i++) count += sampleAt(times[i]!) - sampleAt(times[i - 1]!)
  expect(count).toBe(48000)
})
