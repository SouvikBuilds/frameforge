import { describe, expect, it } from 'vitest'
import { commandFor, commandIds, keyName, keysOf, shortcutOf } from '../config/shortcuts'
import { levelAt } from '../engine/audio/fade'
import { clearVoice } from '../engine/audio/voice'
import { captions } from '../engine/speech/captions'
import { parseCube, styles, tableOf } from '../engine/renderer/resources'
import {
  addAudio,
  addTitle,
  append,
  clipEnd,
  compile,
  cutRanges,
  duck,
  followPath,
  frameCount,
  frameUs,
  poseAt,
  replaceSource,
  setLevels,
  setLook,
  setMask,
  setShape,
  shapeOf,
  setSpeed,
  setTitle,
  setTrack,
  split,
  trim,
  US,
} from '../engine/timeline'
import { anchor, find, patchAt, type Grey } from '../engine/tools/match'
import { corrections, fitShift } from '../engine/tools/steady'
import { newProject, readProject, uid, type AudioClip, type Clip, type TitleClip } from '../types/project'

function scene() {
  const p = newProject()
  const [id, song] = [uid(), uid()]
  const file = { mime: '', size: 9, modified: 1, firstUs: 0 }
  const audio = { codec: 'aac', channels: 2, rate: 48000 }
  const picture = { width: 640, height: 360, fps: 25, codec: 'avc' }
  p.assets.push(
    { kind: 'video', id, name: 'a', storageId: uid(), ...file, ...picture, duration: 10 * US, audio },
    { kind: 'audio', id: song, name: 'b', storageId: uid(), ...file, duration: 20 * US, audio },
  )
  const a = append(p, id)
  const music = addAudio(p, song, 0)
  return { p, a, music }
}
type P = ReturnType<typeof newProject>
const clipOf = (p: P, id: string) =>
  compile(p).spans.find((s) => s.clip.id === id)!.clip as Clip & AudioClip & TitleClip
const trackOf = (p: P, id: string) => compile(p).spans.find((s) => s.clip.id === id)!.trackId

describe('cutting silence', () => {
  it('removes the ranges from the picture and titles, and leaves music alone', () => {
    const { p, a, music } = scene()
    const caption = addTitle(p, 5 * US, undefined, { durationUs: 2 * US })
    const inside = addTitle(p, 3 * US, undefined, { durationUs: US })
    const removed = cutRanges(p, trackOf(p, a), [
      { from: 2 * US, to: 4 * US },
      { from: 6 * US, to: 7 * US },
    ])
    expect(removed).toBe(3 * US)
    const { spans } = compile(p).videos[0]!
    expect(spans.map((s) => [s.start / US, s.end / US, s.clip.inUs / US])).toEqual([
      [0, 2, 0],
      [2, 4, 4],
      [4, 7, 7],
    ])
    expect(clipOf(p, caption)).toMatchObject({ startUs: 3 * US, durationUs: US })
    expect(compile(p).spans.some((s) => s.clip.id === inside)).toBe(false)
    expect(clipOf(p, music)).toMatchObject({ startUs: 0, durationUs: 20 * US })
    readProject(p)
  })
  it('cuts on whole frames, works at other speeds and refuses locked tracks', () => {
    const { p, a } = scene()
    setSpeed(p, a, 1.3)
    const total = clipEnd(clipOf(p, a))
    const removed = cutRanges(p, trackOf(p, a), [{ from: 1_010_101, to: 1_999_999 }])
    expect(removed % 40000).toBe(0)
    const { spans } = compile(p).videos[0]!
    expect(spans).toHaveLength(2)
    expect(spans[1]!.start).toBe(spans[0]!.end)
    expect(spans[1]!.end).toBe(total - removed)
    readProject(p)
    setTrack(p, p.sequence.tracks.find((t) => t.type === 'video')!.id, { locked: true })
    expect(() => cutRanges(p, null, [{ from: 0, to: US }])).toThrow('Unlock')
  })
})
describe('volume points', () => {
  it('lowers music around speech and comes back', () => {
    const { p, music } = scene()
    duck(
      p,
      trackOf(p, music),
      [
        { from: 3 * US, to: 5 * US },
        { from: 6 * US, to: 7 * US },
      ],
      0.2,
    )
    const span = () => compile(p).spans.find((s) => s.clip.id === music)! as Parameters<typeof levelAt>[0]
    const at = (s: number) => levelAt(span(), s * US)
    expect([at(1), at(3), at(5.5), at(7), at(8)]).toEqual([1, 0.2, 0.2, 0.2, 1])
    expect(at(2.85)).toBeCloseTo(0.6)
    readProject(p)
  })
  it('stays at the same moment through splits, trims and speed', () => {
    const { p, a } = scene()
    setLevels(p, a, [
      { at: 2 * US, gain: 1 },
      { at: 4 * US, gain: 0 },
    ])
    const level = (id: string, t: number) =>
      levelAt(compile(p).spans.find((s) => s.clip.id === id)! as Parameters<typeof levelAt>[0], t)
    const right = split(p, a, 3 * US)!
    expect(level(a, 2.5 * US)).toBeCloseTo(0.75)
    expect(level(right, 3.5 * US)).toBeCloseTo(0.25)
    trim(p, right, 'inUs', 3.25 * US)
    expect(level(right, 3.25 * US)).toBeCloseTo(0.25)
    setSpeed(p, right, 0.5)
    expect(level(right, 3.5 * US)).toBeCloseTo(0.25)
    readProject(p)
  })
})
describe('clearer voice', () => {
  it('cuts rumble, lifts consonants and leaves the middle alone', async () => {
    const gain = async (hz: number) => {
      async function* tone() {
        const part = new Float32Array(2 * 48000)
        for (let i = 0; i < part.length; i++) part[i] = 0.25 * Math.sin((2 * Math.PI * hz * (i >> 1)) / 48000)
        yield part.slice(0, 40000)
        yield part.slice(40000)
      }
      let peak = 0,
        at = 0
      for await (const part of clearVoice(tone()))
        for (const v of part) if (at++ > 48000) peak = Math.max(peak, Math.abs(v))
      return 20 * Math.log10(peak / 0.25)
    }
    expect(await gain(40)).toBeLessThan(-12)
    expect(Math.abs(await gain(800))).toBeLessThan(1)
    expect(await gain(3200)).toBeCloseTo(5, 0)
    expect(await gain(15000)).toBeGreaterThan(1)
  })
})
describe('color tables', () => {
  const cube = (size: number, f = (n: number) => n) => {
    const rows = []
    for (let b = 0; b < size; b++)
      for (let g = 0; g < size; g++)
        for (let r = 0; r < size; r++) rows.push([r, g, b].map((n) => f(n / (size - 1)).toFixed(4)).join(' '))
    return 'TITLE "x"\n# note\nLUT_3D_SIZE ' + size + '\n' + rows.join('\r\n') + '\n'
  }
  it('reads a cube file and rejects damaged ones', () => {
    const { size, data } = parseCube(cube(3, (n) => 1 - n))
    expect(size).toBe(3)
    expect(Array.from(data.subarray(0, 8))).toEqual([1, 1, 1, 1, 0.5, 1, 1, 1])
    expect(parseCube(cube(2, () => 0.1234)).data[0]).toBeCloseTo(0.1234, 6)
    expect(() => parseCube(cube(3).slice(0, -30))).toThrow()
    expect(() => parseCube('LUT_1D_SIZE 4')).toThrow('3D')
    expect(() => parseCube('hello')).toThrow()
  })
  it('has valid styles, and a project needs the file it names', () => {
    const { p, a } = scene()
    for (const id of Object.keys(styles)) {
      setLook(p, a, { lut: id })
      expect(() => readProject(p)).not.toThrow()
      expect(tableOf(id)!.data).toHaveLength(4 * 25 ** 3)
    }
    setLook(p, a, { lut: uid() })
    expect(() => readProject(p)).toThrow()
  })
})
describe('graphics and masks', () => {
  it('validates pictures and masks', () => {
    const { p, a } = scene()
    const id = addTitle(p, 0, undefined, {
      text: '',
      graphic: { kind: 'star', width: 0.4, height: 0.4, assetId: null },
    })
    const mask = {
      shape: 'heart',
      x: 0.5,
      y: 0.5,
      width: 0.5,
      height: 0.5,
      feather: 0.2,
      invert: true,
    } as const
    setMask(p, a, mask)
    expect(readProject(p)).toEqual(p)
    setTitle(p, id, { graphic: { kind: 'image', width: 1, height: 1, assetId: null } })
    expect(() => readProject(p)).toThrow()
  })
  it('swaps in a changed copy without moving anything', () => {
    const { p, a } = scene()
    trim(p, a, 'inUs', 2 * US)
    trim(p, a, 'outUs', 6 * US)
    const old = p.assets[0]!
    const made = { ...structuredClone(old), id: uid(), storageId: uid(), duration: 5 * US }
    replaceSource(p, a, made, 1.5 * US)
    expect(clipOf(p, a)).toMatchObject({
      assetId: made.id,
      inUs: 0.5 * US,
      outUs: 4.5 * US,
      durationUs: 4 * US,
    })
    readProject(p)
  })
})
describe('following and steadying', () => {
  /** A repeatable picture with detail everywhere, moved by a fraction of a pixel. */
  const texture = (dx: number, dy: number): Grey => {
    const [width, height] = [160, 120]
    const data = new Float32Array(width * height)
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++) {
        const [u, v] = [x - dx, y - dy]
        data[y * width + x] =
          128 +
          40 * Math.sin(u * 0.31 + Math.sin(v * 0.17)) +
          40 * Math.cos(v * 0.27 + Math.sin(u * 0.11) * 2)
      }
    return { width, height, data }
  }
  it('finds a patch again to a fraction of a pixel, also in other light', () => {
    const patch = patchAt(texture(0, 0), 80, 60, 10)!
    const moved = texture(4.3, -2.6)
    moved.data.forEach((v, i) => (moved.data[i] = v * 0.6 + 50))
    const found = find(moved, patch, 80, 60, 12)
    expect(found.x).toBeCloseTo(84.3, 0)
    expect(Math.abs(found.x - 84.3)).toBeLessThan(0.25)
    expect(Math.abs(found.y - 57.4)).toBeLessThan(0.25)
    expect(found.score).toBeGreaterThan(0.98)
  })
  it('does not slide along stripes', () => {
    const stripes = (dx: number, light: number): Grey => {
      const [width, height] = [160, 120]
      const data = Float32Array.from({ length: width * height }, (_, i) => {
        const y = Math.floor(i / width)
        return 128 + 60 * Math.sin(((i % width) - dx) * 0.4) + light * Math.sin(y * 1.7)
      })
      return { width, height, data }
    }
    const found = find(stripes(3, 1), patchAt(stripes(0, 0), 80, 60, 10)!, 80, 60, 22)
    expect(Math.abs(found.x - 83)).toBeLessThan(0.3)
    expect(Math.abs(found.y - 60)).toBeLessThan(1.5)
  })
  it('chooses a spot that shows movement in every direction', () => {
    const [width, height] = [160, 120]
    // Stripes, with one corner of a bright block 8 pixels below and right of the click.
    const picture = (block: boolean): Grey => ({
      width,
      height,
      data: Float32Array.from({ length: width * height }, (_, i) => {
        const [x, y] = [i % width, Math.floor(i / width)]
        return block && x > 92 && y > 72 ? 250 : 100 + 50 * Math.sin(x * 0.5)
      }),
    })
    expect(anchor(picture(false), 80, 60, 10)).toBeNull()
    const spot = anchor(picture(true), 80, 60, 10)!
    expect(spot.x + 10).toBeGreaterThan(92)
    expect(spot.y + 10).toBeGreaterThan(72)
  })
  it('measures camera movement and ignores things that move by themselves', () => {
    const pairs = Array.from({ length: 40 }, (_, i) => {
      const [x, y] = [(i % 8) * 30 - 105, Math.floor(i / 8) * 30 - 60]
      if (i % 7 === 0) return { x, y, dx: 9, dy: -5 }
      return { x, y, dx: 2 - 0.01 * y + 0.02 * x, dy: 1 + 0.01 * x + 0.02 * y }
    })
    const shift = fitShift(pairs)
    expect(shift.x).toBeCloseTo(2, 1)
    expect(shift.y).toBeCloseTo(1, 1)
    expect(shift.turn).toBeCloseTo(0.01, 2)
    expect(shift.zoom).toBeCloseTo(0.02, 2)
  })
  it('removes shake but keeps a steady pan', () => {
    const pan = Array.from({ length: 90 }, (_, i) => i * 0.01)
    corrections(pan, 15, 0.05).forEach((c) => expect(Math.abs(c)).toBeLessThan(1e-9))
    const shaky = pan.map((v, i) => v + 0.01 * Math.sin(i * 1.9))
    const fixed = corrections(shaky, 15, 0.05).map((c, i) => c + shaky[i]! - pan[i]!)
    fixed.slice(20, 70).forEach((v) => expect(Math.abs(v)).toBeLessThan(0.001))
  })
  it('moves a title along a path', () => {
    const { p } = scene()
    const id = addTitle(p, US)
    const path = Array.from({ length: 2000 }, (_, i) => ({ t: US + i * 1500, x: i / 2000, y: 0 }))
    followPath(p, id, path)
    expect(poseAt(clipOf(p, id), US + 1000 * 1500).x).toBeCloseTo(0.5, 2)
    readProject(p)
  })
})
describe('fast cuts', () => {
  it('starts every clip on its frame after trims and speed changes', () => {
    const { p, a } = scene()
    p.canvas.fps = 24
    const ids = [a, ...Array.from({ length: 11 }, () => append(p, p.assets[0]!.id))]
    // Values as typed in the inspector, with six decimals.
    ids.forEach((id, i) => {
      const frames = 20 + (i % 3) * 10
      trim(p, id, 'outUs', +((14 + frames) / 24).toFixed(6) * US)
      trim(p, id, 'inUs', +(14 / 24).toFixed(6) * US)
      if (i % 2) setSpeed(p, id, i % 4 === 1 ? 2 : 0.5)
    })
    const lane = compile(p).videos[0]!
    let frame = 0
    for (const span of lane.spans) {
      expect(lane.evaluate(frameUs(frame, 24))!.clip.id).toBe(span.clip.id)
      if (frame) expect(lane.evaluate(frameUs(frame - 1, 24))!.clip.id).not.toBe(span.clip.id)
      frame += Math.round((span.clip.durationUs * 24) / US)
    }
    readProject(p)
  })
})
describe('frame count', () => {
  it('has no extra frame from rounding', () => {
    expect(frameCount(frameUs(560, 24) + 1, 24)).toBe(560)
    expect(frameCount(frameUs(560, 24) - 1, 24)).toBe(560)
    expect(frameCount(frameUs(560, 24) + 1000, 24)).toBe(561)
    expect(frameCount(1, 24)).toBe(1)
  })
})
describe('subtitle lines', () => {
  it('does not leave the last word alone', () => {
    const words = 'They said the war was over.'
      .split(' ')
      .map((text, i) => ({ text, startUs: i * 300_000, endUs: i * 300_000 + 280_000 }))
    expect(captions(words, 21).map((c) => c.text)).toEqual(['They said the', 'war was over.'])
  })
})
describe('video shape', () => {
  it.each([
    [3840, 2160, 3840, 2160],
    [2160, 3840, 2160, 3840],
    [2560, 1440, 2560, 1440],
    [7680, 4320, 3840, 2160],
    [4096, 2160, 3840, 2026],
    [113, 201, 114, 202],
  ])('fits the first %i × %i clip within the project limit', (w, h, width, height) => {
    const p = newProject()
    const asset = scene().p.assets[0]!
    if (asset.kind !== 'video') throw Error('Expected a video fixture')
    p.assets.push({ ...asset, width: w, height: h, fps: 59.94 })
    append(p, asset.id)
    expect(readProject(p).canvas).toMatchObject({ width, height, fps: 60 })
  })
  it.each(['4K Wide 16:9', '4K Vertical 9:16'] as const)('preserves %s across imports and saves', (shape) => {
    const p = newProject()
    const asset = scene().p.assets[0]!
    p.assets.push(asset)
    setShape(p, shape)
    append(p, asset.id)
    append(p, asset.id)
    expect(shapeOf(readProject(p).canvas)).toBe(shape)
  })
  it('keeps a chosen shape when the first clip arrives, else follows the clip', () => {
    const { p } = scene()
    expect(p.canvas).toMatchObject({ width: 640, height: 360, fps: 25 })
    const empty = newProject()
    empty.assets.push(p.assets[0]!)
    setShape(empty, 'Vertical 9:16')
    append(empty, p.assets[0]!.id)
    expect(empty.canvas).toMatchObject({ width: 1080, height: 1920, fps: 25 })
    readProject(empty)
  })
})
describe('shortcuts', () => {
  const press = (key: string, more = {}) =>
    shortcutOf({ key, ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, ...more })
  it('names combinations and finds their command', () => {
    expect(press(' ')).toBe('space')
    expect(press('Z', { metaKey: true, shiftKey: true })).toBe('mod+shift+z')
    expect(press('?', { shiftKey: true })).toBe('?')
    expect(press('Shift', { shiftKey: true })).toBeUndefined()
    expect(commandFor('mod+shift+z')).toBe('redo')
    expect(commandFor(press('Backspace', { shiftKey: true })!)).toBe('lift')
    expect(keyName('mod+shift+z')).toBe('⌘/Ctrl Shift Z')
    expect(keyName('+')).toBe('+')
  })
  it('gives every shortcut to one command only', () => {
    const all = commandIds.flatMap(keysOf)
    expect(new Set(all).size).toBe(all.length)
  })
})
