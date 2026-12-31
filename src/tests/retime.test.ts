import { edit, history, travel } from '../engine/history'
import { describe, expect, it } from 'vitest'
import { levelAt } from '../engine/audio/fade'
import { stretch } from '../engine/audio/stretch'
import {
  append,
  clipEnd,
  frameUs,
  moveKey,
  moveLevel,
  compile,
  insertFreeze,
  poseAt,
  replaceRamped,
  replaceReversed,
  lookAt,
  setAllLooks,
  setColor,
  setKey,
  split,
  setLevel,
  US,
} from '../engine/timeline'
import { denoise, noiseOf } from '../engine/tools/denoise'
import {
  appliedRamp,
  velocityPreset,
  velocityAt,
  backwards,
  curves,
  framesBackwards,
  warp,
  type Curve,
} from '../engine/tools/retime'
import { velocitySchema, newProject, readProject, uid, type Asset, type Clip } from '../types/project'

const video = (seconds: number): Asset => ({
  id: uid(),
  name: 'a.mp4',
  size: 1,
  mime: 'video/mp4',
  modified: 0,
  storageId: uid(),
  kind: 'video',
  duration: seconds * US,
  firstUs: 0,
  width: 320,
  height: 180,
  fps: 24,
  codec: 'avc',
  audio: { codec: 'aac', channels: 2, rate: 48000 },
})
function scene() {
  const p = newProject(),
    asset = video(4)
  p.assets.push(asset)
  const ids = [append(p, asset.id), append(p, asset.id)] as [string, string]
  const { clips } = p.sequence.tracks.find((t) => t.type === 'video')!
  return { p, ids, clips: clips as Clip[] }
}
async function* parts(samples: Float32Array, size = 1000) {
  for (let i = 0; i < samples.length; i += 2 * size) yield samples.slice(i, i + 2 * size)
}
async function collect(source: AsyncIterable<Float32Array>) {
  const all: number[] = []
  for await (const part of source) for (const v of part) all.push(v)
  return Float32Array.from(all)
}
const rms = (s: Float32Array, from: number, to: number) =>
  Math.sqrt(s.slice(2 * from, 2 * to).reduce((sum, v) => sum + v * v, 0) / (2 * (to - from)))

describe('gradual speed', () => {
  it('relates both times in both directions', () => {
    for (const curve of Object.keys(curves) as Curve[]) {
      const { total, toOut, toSource } = warp(curve, 3)
      expect(toOut(3)).toBeCloseTo(total, 6)
      expect(total).toBeGreaterThan(1.5)
      expect(total).toBeLessThan(6)
      for (const s of [0, 0.4, 1.5, 2.9]) expect(toSource(toOut(s))).toBeCloseTo(s, 6)
    }
    const { toSource, total } = warp('up', 3)
    expect(toSource(0.1) / 0.1).toBeCloseTo(0.5, 1)
    expect((3 - toSource(total - 0.1)) / 0.1).toBeCloseTo(2, 1)
  })
  it('stretches sound along a curve to the exact length', async () => {
    const samples = new Float32Array(96000).map((_, i) => Math.sin((Math.floor(i / 2) * 2 * Math.PI) / 96))
    const { total, toSource } = warp('up', 1)
    const count = Math.ceil(total * 48000)
    const out = await collect(stretch(parts(samples), (n) => toSource(n / 48000) * 48000, count))
    expect(out.length).toBe(2 * count)
    expect(rms(out, 4800, count - 4800)).toBeGreaterThan(0.6)
  })
  it('changes the length and moves later clips and keyframes', () => {
    const { p, ids, clips } = scene()
    setKey(p, ids[0], 2 * US, { scale: 2 })
    replaceRamped(p, ids[0], video(8), warp('up', 4).total * US)
    const [a, b] = clips as [Clip, Clip]
    expect(b.startUs).toBe(clipEnd(a))
    const ratio = a.durationUs / (4 * US)
    expect(a.motion && 'keys' in a.motion && a.motion.keys.at(-1)!.at / US).toBeCloseTo(2 * ratio, 3)
    expect(() => readProject(JSON.parse(JSON.stringify(p)))).not.toThrow()
  })
})
describe('backwards', () => {
  it('turns sound around across pieces', async () => {
    const samples = Float32Array.from({ length: 5000 }, (_, i) => i)
    const read = (from: number, n: number) => parts(samples.slice(2 * from, 2 * (from + n)), 70)
    const out = await collect(backwards(read, 2500, 600))
    expect(out.length).toBe(5000)
    for (let i = 0; i < 2500; i++) {
      expect(out[2 * i]).toBe(samples[2 * (2499 - i)])
      expect(out[2 * i + 1]).toBe(samples[2 * (2499 - i) + 1])
    }
  })
  it('gives every frame once in reverse, also with uneven times', async () => {
    const times = [0, 0.04, 0.1, 0.13, 0.2, 0.24, 0.31, 0.36, 0.4]
    // Like a decoder: the frame on screen at the start comes first.
    async function* read(from: number, to: number) {
      for (const [i, timestamp] of times.entries())
        if (timestamp < to && (times[i + 1] ?? 0.45) > from) yield { canvas: i, timestamp }
    }
    const seen: { canvas: number; at: number }[] = []
    for await (const frame of framesBackwards(read, 0, 0.45, 0.09)) seen.push(frame)
    expect(seen.map((f) => f.canvas)).toEqual([8, 7, 6, 5, 4, 3, 2, 1, 0])
    expect(seen[1]!.at).toBeCloseTo(0.05 - 0.0005, 6)
  })
  it('keeps the same part of the source', () => {
    const { p, ids, clips } = scene()
    Object.assign(clips[0]!, { inUs: US, outUs: 3 * US, durationUs: 2 * US })
    replaceReversed(p, ids[0], video(2.5), 3.5 * US)
    expect([clips[0]!.inUs, clips[0]!.outUs]).toEqual([0.5 * US, 2.5 * US])
  })
})
describe('freeze', () => {
  it('puts a still between both parts and keeps the movement there', () => {
    const { p, ids, clips } = scene()
    setKey(p, ids[0], 0, { scale: 1 })
    setKey(p, ids[0], 4 * US, { scale: 3, ease: 'linear' })
    const pose = poseAt(clips[0]!, US)
    const id = insertFreeze(p, ids[0], US, video(10.1), 2 * US)
    expect(clips.map((c) => [c.startUs / US, c.durationUs / US])).toEqual([
      [0, 1],
      [1, 2],
      [3, 3],
      [6, 4],
    ])
    expect(clips[1]!.id).toBe(id)
    expect(poseAt(clips[1]!, 2 * US).scale).toBeCloseTo(pose.scale, 6)
    expect(poseAt(clips[2]!, 3 * US).scale).toBeCloseTo(pose.scale, 6)
    expect(() => readProject(JSON.parse(JSON.stringify(p)))).not.toThrow()
  })
  it('works on the first frame', () => {
    const { p, ids, clips } = scene()
    insertFreeze(p, ids[0], 0, video(10.1), 2 * US)
    expect(clips.map((c) => c.startUs / US)).toEqual([0, 2, 6])
  })
})
describe('noise', () => {
  it('removes steady noise and keeps the sound and the length', async () => {
    const n = 48000 * 4
    let seed = 1
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5
    const on = (i: number) => i % 48000 > 24000
    const samples = new Float32Array(2 * n)
    for (let i = 0; i < n; i++) {
      const v = on(i) ? 0.3 * Math.sin((2 * Math.PI * 440 * i) / 48000) : 0
      samples[2 * i] = v + 0.04 * random()
      samples[2 * i + 1] = v + 0.04 * random()
    }
    const out = await collect(denoise(parts(samples), await noiseOf(parts(samples)), n))
    expect(out.length).toBe(2 * n)
    const quiet = (s: Float32Array) => rms(s, 102000, 115000),
      loud = (s: Float32Array) => rms(s, 126000, 142000)
    expect(quiet(out) / quiet(samples)).toBeLessThan(0.25)
    expect(loud(out) / loud(samples)).toBeCloseTo(1, 1)
    // The same moment, not a shifted one.
    let same = 0
    for (let i = 126000; i < 142000; i++) same += Math.abs(out[2 * i]! - samples[2 * i]!)
    expect(same / 16000).toBeLessThan(0.03)
  })
})
describe('volume points', () => {
  it('changes the volume evenly and can delete a point', () => {
    const { p, ids, clips } = scene()
    setLevel(p, ids[0], 2 * US, 0)
    setLevel(p, ids[0], 0, 1)
    setLevel(p, ids[0], 1000, 0.8)
    expect(clips[0]!.levels.length).toBe(2)
    const span = compile(p).sources[0]!.spans[0]!
    expect(levelAt(span, US)).toBeCloseTo(0.4, 2)
    setLevel(p, ids[0], 2 * US, null)
    expect(clips[0]!.levels).toEqual([{ at: 0, gain: 0.8 }])
  })
})
describe('color points', () => {
  it('changes colors evenly and keeps them through a split and a freeze', () => {
    const { p, ids, clips } = scene()
    setColor(p, ids[0], 0, {})
    setColor(p, ids[0], 4 * US, { saturation: -1 })
    expect(lookAt(clips[0]!, US).saturation).toBeCloseTo(-0.25, 6)
    split(p, ids[0], 2 * US)
    expect(lookAt(clips[1]!, 3 * US).saturation).toBeCloseTo(-0.75, 6)
    insertFreeze(p, ids[0], US, video(10.1), 2 * US)
    expect(lookAt(clips[1]!, 2 * US).saturation).toBeCloseTo(-0.25, 6)
    expect(lookAt(clips[2]!, 3 * US).saturation).toBeCloseTo(-0.25, 6)
    expect(() => readProject(JSON.parse(JSON.stringify(p)))).not.toThrow()
  })
  it('keeps the points of the clip whose look is used everywhere', () => {
    const { p, ids, clips } = scene()
    setColor(p, ids[0], 0, { warmth: 0.5 })
    setAllLooks(p, lookAt(clips[0]!, 0), ids[0])
    expect(clips.map((c) => c.colors.length)).toEqual([1, 0])
    expect(clips[1]!.look.warmth).toBe(0.5)
  })
  it('leaves its colors behind when the last point is deleted', () => {
    const { p, ids, clips } = scene()
    setColor(p, ids[0], US, { brightness: 0.4 })
    setColor(p, ids[0], US, null)
    expect(clips[0]!.colors).toEqual([])
    expect(clips[0]!.look.brightness).toBe(0.4)
  })
})
describe('graph', () => {
  it('moves keyframes on whole frames and never past another one', () => {
    const { p, ids } = scene()
    const clip = ids[0]
    setKey(p, clip, 0, { scale: 1 })
    setKey(p, clip, 2 * US, { scale: 2 })
    setKey(p, clip, 3.5 * US, { scale: 1 })
    moveKey(p, clip, 1, 2.51 * US, { scale: 3 })
    const span = compile(p).videos[0]!.spans[0]!
    expect(poseAt(span.clip, 2.5 * US).scale).toBeCloseTo(3, 6)
    moveKey(p, clip, 1, 9 * US, {})
    moveKey(p, clip, 0, -US, {})
    const { motion } = compile(p).videos[0]!.spans[0]!.clip
    expect(motion && 'keys' in motion && motion.keys.map((k) => k.at)).toEqual([0, frameUs(83, 24), 3.5 * US])
  })
  it('moves volume points', () => {
    const { p, ids } = scene()
    const music = ids[0]
    setLevel(p, music, 0, 1)
    setLevel(p, music, 2 * US, 0.5)
    moveLevel(p, music, 1, 3 * US, 3)
    expect(compile(p).sources[0]!.spans[0]!.clip.levels).toEqual([
      { at: 0, gain: 1 },
      { at: 3 * US, gain: 2 },
    ])
  })
})

describe('editable velocity graph', () => {
  it('uses source percentages and integrates speed, including exact endpoints', () => {
    const curve = velocityPreset('flat')
    curve.interpolation = 'linear'
    curve.points[1]!.speed = 0.5
    expect(velocityAt(curve, 0.25)).toBe(0.75)
    const numbers = warp(curve, 2)
    expect(numbers.total).toBeCloseTo(4 * Math.log(2), 5)
    expect(numbers.toOut(1)).toBeCloseTo(numbers.total / 2, 6)
    for (const t of [0, 0.01, 0.1, 0.34, 1, 1.25, 2])
      expect(numbers.toSource(numbers.toOut(t))).toBeCloseTo(t, 7)
    curve.interpolation = 'smooth'
    expect(velocityAt(curve, 0.25)).toBeCloseTo(Math.SQRT1_2)
    expect(velocityAt(curve, 0.5)).toBe(0.5)
    expect(velocityAt(curve, 1)).toBe(1)
    for (const speed of [0.25, 1, 4]) {
      const flat = velocityPreset('flat')
      flat.points.forEach((p) => (p.speed = speed))
      expect(warp(flat, 2).total).toBeCloseTo(2 / speed, 7)
    }
  })
  it('preserves the four original gradual speed curves', () => {
    for (const name of Object.keys(curves) as Curve[]) {
      const smooth = (u: number) => u * u * (3 - 2 * u)
      for (const u of [0, 0.15, 0.35, 0.5, 0.85, 1]) {
        const valley = smooth(Math.min(1, Math.abs(2 * u - 1) * 1.5))
        const offset = { up: smooth(u), down: 1 - smooth(u), hero: valley, rush: 1 - valley }[name]
        expect(velocityAt(velocityPreset(name), u)).toBeCloseTo(0.5 * 4 ** offset, 7)
      }
    }
  })
  it('keeps the source and curve through save, undo and redo, and respects later trims', () => {
    const { p, ids } = scene()
    const sourceId = p.assets[0]!.id
    const curve = velocityPreset('hero')
    curve.points[2]!.speed = 0.25
    const recipe = { sourceId, fromUs: 0, toUs: 4 * US, curve }
    const changed = edit(history(p), (d) =>
      replaceRamped(d, ids[0], video(16), warp(curve, 4).total * US, recipe),
    )
    const before = travel(changed)
    expect(before.project.sequence).toEqual(p.sequence)
    const restored = readProject(JSON.parse(JSON.stringify(travel(before, true).project)))
    const { clip, asset } = compile(restored).videos[0]!.spans[0]!
    expect(appliedRamp(clip, asset)).toEqual({ ...recipe, usedUs: clip.outUs })
    expect(appliedRamp({ ...clip, inUs: US }, asset)).toBeUndefined()
    expect(appliedRamp({ ...clip, outUs: clip.outUs - US }, asset)).toBeUndefined()
    asset.ramp!.sourceId = uid()
    expect(() => readProject(restored)).toThrow()
  })
  it('rejects missing endpoints, crossed points, invalid speeds and malformed easing', () => {
    const valid = velocityPreset('up')
    expect(velocitySchema.parse(valid)).toEqual(valid)
    for (const point of [
      { at: 0, speed: 1 },
      { at: 0.997, speed: 1 },
      { at: 0.5, speed: 0 },
      { at: 0.5, speed: 4.01 },
    ]) {
      expect(() =>
        velocitySchema.parse({ ...valid, points: [valid.points[0], point, valid.points[1]] }),
      ).toThrow()
    }
    expect(() => velocitySchema.parse({ ...valid, interpolation: 'bounce' })).toThrow()
    expect(() =>
      velocitySchema.parse({ ...valid, points: [{ at: 0.1, speed: 1 }, valid.points[1]] }),
    ).toThrow()
  })
})
