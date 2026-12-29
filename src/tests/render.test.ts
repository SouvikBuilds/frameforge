import { describe, it, expect } from 'vitest'
import { block, mix, type Part } from '../engine/audio/render'
import { place } from '../engine/renderer/compose'
import { newVisual } from '../types/project'

function part(start: number, end: number, value: number, chunk: number, gain = 1) {
  const log = { opened: 0, closed: 0 }
  const source: Part = {
    start,
    end,
    gain,
    open: async function* () {
      log.opened++
      try {
        for (let at = start; at < end; at += chunk)
          yield new Float32Array(2 * Math.min(chunk, end - at)).fill(value)
      } finally {
        log.closed++
      }
    },
  }
  return { source, log }
}
async function render(parts: Part[], total: number) {
  const out: number[] = []
  for await (const { start, samples } of mix(parts, total)) {
    expect(start).toBe(out.length)
    for (let i = 0; i < samples.length; i += 2) out.push(samples[i]!)
  }
  return out
}
describe('mix', () => {
  it('sums overlaps on exact sample boundaries and fills gaps with silence', async () => {
    const a = part(0, 5000, 0.25, 777),
      b = part(3001, 9000, 0.5, 4096, 0.5),
      c = part(12001, 12003, 0.125, 1)
    const out = await render([c.source, b.source, a.source], 13000)
    expect(out).toHaveLength(13000)
    const expected = (i: number) =>
      (i < 5000 ? 0.25 : 0) + (i >= 3001 && i < 9000 ? 0.25 : 0) + (i === 12001 || i === 12002 ? 0.125 : 0)
    expect(out.findIndex((v, i) => v !== expected(i))).toBe(-1)
    for (const { log } of [a, b, c]) expect(log).toEqual({ opened: 1, closed: 1 })
  })
  it('limits the sum at full scale and closes open parts when cancelled', async () => {
    const a = part(0, 9000, 0.9, 1000),
      b = part(0, 9000, 0.9, 1000)
    const stream = mix([a.source, b.source], 9000)
    const first = await stream.next()
    expect(first.value?.samples).toHaveLength(2 * block)
    expect(Math.max(...first.value!.samples)).toBe(1)
    await stream.return(undefined)
    expect([a.log.closed, b.log.closed]).toEqual([1, 1])
  })
})
describe('place', () => {
  const box = (v = newVisual(), w = 640, h = 480) => place(w, h, v, 1920, 1080)
  it('letterboxes with fit and covers with fill', () => {
    const fit = box()
    expect(fit.target).toEqual({ x: -720, y: -540, w: 1440, h: 1080 })
    expect(fit.pivot).toEqual({ x: 960, y: 540 })
    expect(box({ ...newVisual(), fit: 'fill' }).target).toMatchObject({ w: 1920, h: 1440 })
  })
  it('keeps an untransformed layer in place when only its anchor moves', () => {
    const { pivot, target } = box({ ...newVisual(), anchorX: 0, anchorY: 1 })
    expect([pivot.x + target.x, pivot.y + target.y]).toEqual([240, 0])
  })
  it('crops without rescaling the remaining picture', () => {
    const v = { ...newVisual(), crop: { left: 0.25, top: 0, right: 0.25, bottom: 0.5 } }
    expect(box(v).source).toEqual({ x: 160, y: 0, w: 320, h: 240 })
    expect(box(v).target).toEqual({ x: -360, y: -540, w: 720, h: 540 })
  })
})
