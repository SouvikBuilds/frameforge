import { describe, expect, it } from 'vitest'
import { levelAt } from '../engine/audio/fade'
import { stretch } from '../engine/audio/stretch'
import {
  addAudio,
  append,
  clipEnd,
  compile,
  moveEdge,
  poseAt,
  relocate,
  setDissolve,
  setGain,
  setKey,
  setSpeed,
  split,
  trim,
  US,
} from '../engine/timeline'
import { newProject, readProject, uid, type AudioClip, type Clip } from '../types/project'

function scene(length = 4 * US) {
  const p = newProject()
  const [id, song] = [uid(), uid()]
  const file = { mime: '', size: 9, modified: 1, firstUs: 0 }
  const audio = { codec: 'aac', channels: 2, rate: 48000 }
  const picture = { width: 640, height: 360, fps: 30, codec: 'avc' }
  p.assets.push(
    { kind: 'video', id, name: 'a', storageId: uid(), ...file, ...picture, duration: length, audio },
    { kind: 'audio', id: song, name: 'b', storageId: uid(), ...file, duration: length, audio },
  )
  return { p, song, a: append(p, id), b: append(p, id) }
}
type P = ReturnType<typeof newProject>
const clipOf = (p: P, id: string) => compile(p).spans.find((s) => s.clip.id === id)!.clip as Clip & AudioClip

describe('clip speed', () => {
  it('changes the length, closes up later clips and maps every time to the source', () => {
    const { p, a, b } = scene()
    setSpeed(p, a, 2)
    expect(clipOf(p, a).durationUs).toBe(2 * US)
    expect(clipOf(p, b).startUs).toBe(2 * US)
    expect(compile(p).evaluate(1.5 * US)!.sourceUs).toBe(3 * US)
    setSpeed(p, a, 0.5)
    expect(clipOf(p, b).startUs).toBe(8 * US)
    expect(compile(p).evaluate(3 * US)!.sourceUs).toBe(1.5 * US)
    setSpeed(p, a, 1)
    expect(clipOf(p, a)).toMatchObject({ inUs: 0, outUs: 4 * US, durationUs: 4 * US })
    readProject(p)
  })
  it('stays exact through many odd splits, so no gap or overlap appears', () => {
    for (const speed of [0.25, 0.3333, 0.77, 1.1, 3.7, 8]) {
      const { p, a, b } = scene(3_999_999)
      setSpeed(p, a, speed)
      const end = clipEnd(clipOf(p, a))
      const before = [0.1, 0.35, 0.8].map((n) => compile(p).evaluate(Math.floor(end * n))!.sourceUs)
      let id = a
      for (const at of [100_003, 33_331, 70_007]) id = split(p, id, at)!
      const { spans } = compile(p).videos[0]!
      spans.forEach((s, i) => expect(s.start).toBe(spans[i - 1]?.end ?? 0))
      expect(clipOf(p, b).startUs).toBe(end)
      const after = [0.1, 0.35, 0.8].map((n) => compile(p).evaluate(Math.floor(end * n))!.sourceUs)
      after.forEach((n, i) => expect(Math.abs(n - before[i]!)).toBeLessThanOrEqual(2))
      readProject(p)
    }
  })
  it('trims in source time and makes room for transitions inside the source', () => {
    for (const speed of [0.3, 1, 2.6]) {
      const { p, a, b } = scene()
      setSpeed(p, a, speed)
      setSpeed(p, b, 1.7)
      trim(p, a, 'inUs', US)
      expect(clipOf(p, a).durationUs).toBe(Math.round((3 * US) / speed))
      setDissolve(p, b, US)
      const [first, second] = compile(p).videos[0]!.spans
      expect(second!.lead).toBe(500_000)
      expect(first!.sourceOut).toBeLessThanOrEqual(4 * US)
      expect(second!.sourceIn).toBeGreaterThanOrEqual(0)
      readProject(p)
    }
  })
  it('keeps keyframes on the same picture', () => {
    const { p, a } = scene()
    setKey(p, a, US, { x: 0 })
    setKey(p, a, 3 * US, { x: 1 })
    const wanted = poseAt(clipOf(p, a), 1.6 * US).x
    setSpeed(p, a, 2)
    expect(poseAt(clipOf(p, a), 0.8 * US).x).toBeCloseTo(wanted, 9)
    trim(p, a, 'inUs', 0.5 * US)
    expect(poseAt(clipOf(p, a), 0.55 * US).x).toBeCloseTo(wanted, 9)
  })
  it('never pushes audio, and trims its edges within the source', () => {
    const { p, song } = scene()
    const one = addAudio(p, song, 0),
      two = addAudio(p, song, 4 * US)
    expect(() => setSpeed(p, one, 0.5)).toThrow('Move that clip')
    setSpeed(p, one, 2)
    expect(clipOf(p, two).startUs).toBe(4 * US)
    moveEdge(p, one, 'start', 0.5 * US)
    expect(clipOf(p, one)).toMatchObject({ inUs: US, outUs: 4 * US, durationUs: 1.5 * US })
    moveEdge(p, one, 'end', 9 * US)
    moveEdge(p, one, 'start', 0)
    expect(clipOf(p, one)).toMatchObject({ startUs: 0, inUs: 0, outUs: 4 * US, durationUs: 2 * US })
    relocate(p, one, compile(p).lanes[0]!.track.id, 9 * US)
    readProject(p)
  })
  it('sets the volume of one clip', () => {
    const { p, a, b } = scene()
    setGain(p, a, 0.25)
    const [first, second] = compile(p).videos[0]!.spans
    expect(levelAt(first!, US)).toBe(0.25)
    expect(levelAt(second!, 5 * US)).toBe(1)
    setGain(p, b, 9)
    expect(clipOf(p, b).gain).toBe(2)
  })
  it('rejects a clip whose length does not match its speed', () => {
    const { p, a } = scene()
    compile(p).videos[0]!.track.clips.find((c) => c.id === a)!.speed = 2
    expect(() => readProject(p)).toThrow()
  })
})

describe('time stretching', () => {
  const RATE = 48000
  async function* tone(hz: number, count: number) {
    for (let at = 0; at < count; at += 1000) {
      const part = new Float32Array(2 * Math.min(1000, count - at))
      for (let i = 0; i < part.length; i++)
        part[i] = 0.5 * Math.sin((2 * Math.PI * hz * (at + (i >> 1))) / RATE) * (i % 2 ? 0.5 : 1)
      yield part
    }
  }
  const level = (samples: number[], hz: number) => {
    let re = 0,
      im = 0
    samples.forEach((v, i) => {
      re += v * Math.cos((2 * Math.PI * hz * i) / RATE)
      im += v * Math.sin((2 * Math.PI * hz * i) / RATE)
    })
    return (2 * Math.hypot(re, im)) / samples.length
  }
  it('gives the exact length and keeps pitch, loudness and channels', async () => {
    for (const speed of [0.25, 0.5, 1.5, 4, 8])
      for (const hz of [110, 440, 3000]) {
        const length = 30001,
          left: number[] = [],
          right: number[] = []
        for await (const part of stretch(tone(hz, Math.ceil(length * speed)), speed, length))
          for (let i = 0; i < part.length; i += 2) {
            left.push(part[i]!)
            right.push(part[i + 1]!)
          }
        expect(left).toHaveLength(length)
        const middle = [2000, 26000] as const
        expect(level(left.slice(...middle), hz)).toBeGreaterThan(0.46)
        expect(level(right.slice(...middle), hz)).toBeGreaterThan(0.23)
        expect(level(left.slice(...middle), hz * speed)).toBeLessThan(0.05)
      }
  })
  it('moves events to the right time', async () => {
    async function* click() {
      const part = new Float32Array(2 * 2 * RATE)
      part.fill(0.8, 2 * RATE, 2 * RATE + 2000)
      yield part
    }
    for (const speed of [0.5, 2]) {
      let at = 0,
        first = -1
      for await (const part of stretch(click(), speed, (2 * RATE) / speed)) {
        const i = part.findIndex((v) => Math.abs(v) > 0.4)
        if (first < 0 && i >= 0) first = at + i / 2
        at += part.length / 2
      }
      expect(Math.abs(first - RATE / speed)).toBeLessThan(0.025 * RATE)
    }
  })
})
