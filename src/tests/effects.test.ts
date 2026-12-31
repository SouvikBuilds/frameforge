import { isPlain } from '../engine/renderer/grade'
import { describe, expect, it } from 'vitest'
import { clipMoves, looks, nameOf, titleMoves } from '../config/effects'
import { edit, history, travel } from '../engine/history'
import { animate } from '../engine/renderer/title'
import {
  addTitle,
  append,
  compile,
  duplicate,
  poseAt,
  setAllLooks,
  setLook,
  setColor,
  lookAt,
  setMotion,
  setTrack,
  split,
  US,
} from '../engine/timeline'
import { newProject, newTitle, readProject, uid, type Clip, type TitleClip } from '../types/project'

function scene() {
  const p = newProject()
  const id = uid()
  const file = { name: 'a.mp4', mime: 'video/mp4', size: 9, modified: 1, firstUs: 0, codec: 'avc' }
  const picture = { width: 640, height: 360, fps: 24, audio: null }
  p.assets.push({ kind: 'video', id, storageId: uid(), ...file, ...picture, duration: 4 * US })
  return { p, a: append(p, id), b: append(p, id), title: addTitle(p, 0) }
}
const clipOf = (p: ReturnType<typeof newProject>, id: string) =>
  compile(p).spans.find((s) => s.clip.id === id)!.clip as Clip & TitleClip
describe('color', () => {
  it('stores a filter as plain slider values, one clip at a time or on all of them', () => {
    const { p, a, b } = scene()
    setLook(p, a, looks.Warm!)
    expect(nameOf(looks, clipOf(p, a).look)).toBe('Warm')
    expect(nameOf(looks, clipOf(p, b).look)).toBe('None')
    setLook(p, a, { contrast: 0.5 })
    expect(nameOf(looks, clipOf(p, a).look)).toBeUndefined()
    setAllLooks(p, clipOf(p, a).look)
    expect(clipOf(p, b).look).toEqual(clipOf(p, a).look)
    setLook(p, b, { contrast: 0 })
    expect(clipOf(p, a).look.contrast).toBe(0.5)
    readProject(p)
  })
  it('gives copies their own values, leaves locked tracks alone and can be undone', () => {
    const { p, a } = scene()
    const copy = duplicate(p, a)!
    setLook(p, copy, { fade: 1 })
    expect(clipOf(p, a).look.fade).toBe(0)
    const h = edit(history(readProject(p)), (d) => setAllLooks(d, looks.Cool!))
    expect(travel(h).project.sequence).toEqual(p.sequence)
    setTrack(p, p.sequence.tracks[0]!.id, { locked: true })
    const before = structuredClone(p)
    setAllLooks(p, looks.Cool!)
    setLook(p, a, looks.Cool!)
    expect(p).toEqual(before)
  })
  it('has only valid presets', () => {
    for (const look of Object.values(looks)) {
      const { p, a } = scene()
      setLook(p, a, look)
      expect(() => readProject(p)).not.toThrow()
    }
  })
})
describe('movement', () => {
  it('runs steadily from the first value to the last', () => {
    const { p, a, title } = scene()
    setMotion(p, a, clipMoves['Zoom in']!)
    setMotion(p, title, titleMoves['Drift up']!)
    readProject(p)
    expect(poseAt(clipOf(p, a), 0)).toEqual({ scale: 1, x: 0, y: 0, rotation: 0, opacity: 1 })
    expect(poseAt(clipOf(p, a), 2 * US).scale).toBeCloseTo(1.1)
    expect(poseAt(clipOf(p, a), 4 * US).scale).toBeCloseTo(1.2)
    expect(poseAt(clipOf(p, title), 2 * US).y).toBeCloseTo(0)
    setMotion(p, a, null)
    expect(poseAt(clipOf(p, a), US)).toEqual({ scale: 1, x: 0, y: 0, rotation: 0, opacity: 1 })
  })
  it('does not change when a clip or title is split', () => {
    const { p, a, title } = scene()
    for (const [id, motion] of [
      [a, clipMoves['Pan left']!],
      [title, titleMoves['Zoom out']!],
    ] as const) {
      setMotion(p, id, motion)
      const times = [0, 0.7, 1.5, 1.6, 3.9].map((n) => n * US)
      const before = times.map((t) => poseAt(clipOf(p, id), t))
      const right = split(p, id, 1.5 * US)!
      times.forEach((t, i) => {
        const pose = poseAt(clipOf(p, t < 1.5 * US ? id : right), t)
        for (const key of ['scale', 'x', 'y'] as const) expect(pose[key]).toBeCloseTo(before[i]![key], 9)
      })
    }
    readProject(p)
  })
  it('shows words over the length of the entrance', () => {
    const title = { ...newTitle(), enter: { type: 'words' as const, us: 2 * US } }
    expect(animate(title, 0, 4 * US).words).toBe(0)
    expect(animate(title, US, 4 * US)).toMatchObject({ words: 0.5, opacity: 1 })
    expect(animate(title, 2 * US, 4 * US).words).toBe(1)
  })
})

describe('precision grading', () => {
  it('retains quarter steps across animated points and project restores', () => {
    const { p, a } = scene()
    const start = {
      brightness: 0.0025,
      contrast: -0.005,
      exposure: 0.05,
      shadows: 0.2,
      highlights: -0.12,
      midtones: 0.05,
      tint: 0.25,
    }
    setLook(p, a, start)
    setColor(p, a, 0, {})
    setColor(p, a, 2 * US, {
      brightness: 0.0075,
      contrast: 0,
      exposure: 0.15,
      shadows: 0.4,
      midtones: 0.15,
      highlights: -0.04,
      tint: -0.25,
    })
    const clip = clipOf(readProject(JSON.parse(JSON.stringify(p))), a)
    expect(lookAt(clip, 0)).toMatchObject(start)
    const middle = lookAt(clip, US)
    for (const [k, v] of Object.entries({
      brightness: 0.005,
      contrast: -0.0025,
      exposure: 0.1,
      shadows: 0.3,
      midtones: 0.1,
      highlights: -0.08,
      tint: 0,
    }))
      expect(middle[k as keyof typeof start]).toBeCloseTo(v, 7)
    setColor(p, a, 2 * US, null)
    setColor(p, a, 0, null)
    expect(clipOf(p, a).look).toMatchObject(start)
    setLook(p, a, { exposure: 3.1 })
    expect(() => readProject(p)).toThrow()
  })
  it('matches each preset after reopening and resets the added controls', () => {
    const { p, a } = scene()
    for (const [label, look] of Object.entries(looks)) {
      setLook(p, a, look)
      expect(nameOf(looks, clipOf(readProject(p), a).look)).toBe(label)
    }
    expect(isPlain(looks.None!)).toBe(true)
    for (const key of ['exposure', 'tint', 'shadows', 'midtones', 'highlights'])
      expect(isPlain({ ...looks.None!, [key]: 0.0025 })).toBe(false)
  })
})
