import { describe, expect, it } from 'vitest'
import { clipMoves } from '../config/effects'
import { edit, history, travel } from '../engine/history'
import {
  addTitle,
  append,
  compile,
  duplicate,
  keyAt,
  moveEdge,
  poseAt,
  removeKey,
  setBlend,
  setDissolve,
  setKey,
  setMotion,
  setTrack,
  setTransition,
  split,
  trim,
  US,
} from '../engine/timeline'
import { newProject, readProject, uid, type Clip, type TitleClip } from '../types/project'

function scene() {
  const p = newProject()
  const id = uid()
  const file = { name: 'a.mp4', mime: 'video/mp4', size: 9, modified: 1, firstUs: 0, codec: 'avc' }
  const picture = { width: 640, height: 360, fps: 25, audio: null }
  p.assets.push({ kind: 'video', id, storageId: uid(), ...file, ...picture, duration: 4 * US })
  return { p, a: append(p, id), b: append(p, id), title: addTitle(p, 0) }
}
const clipOf = (p: ReturnType<typeof newProject>, id: string) =>
  compile(p).spans.find((s) => s.clip.id === id)!.clip as Clip & TitleClip
const keysOf = (clip: Clip) => (clip.motion && 'keys' in clip.motion ? clip.motion.keys : [])

describe('keyframes', () => {
  it('moves between keys with easing and holds outside them', () => {
    const { p, a } = scene()
    setKey(p, a, US, { scale: 1, ease: 'linear' })
    setKey(p, a, 2 * US, { scale: 2, rotation: 90, opacity: 0, ease: 'hold' })
    setKey(p, a, 3 * US, { scale: 4 })
    const at = (s: number) => poseAt(clipOf(p, a), s * US)
    expect(at(0).scale).toBe(1)
    expect(at(1.5)).toEqual({ scale: 1.5, x: 0, y: 0, rotation: 45, opacity: 0.5 })
    expect(at(2.9).scale).toBe(2)
    expect(at(3).scale).toBe(4)
    expect(at(3.9).scale).toBe(4)
    setKey(p, a, US, { ease: 'smooth' })
    expect(at(1.25).scale).toBeCloseTo(1.15625)
    expect(at(1.5).scale).toBeCloseTo(1.5)
    readProject(p)
  })
  it('changes the key on the same frame, and adds a new one without moving the picture there', () => {
    const { p, a } = scene()
    setKey(p, a, 0, { x: 0, ease: 'linear' })
    setKey(p, a, 2 * US, { x: 1 })
    setKey(p, a, US)
    expect(keysOf(clipOf(p, a)).map((k) => k.x)).toEqual([0, 0.5, 1])
    setKey(p, a, US + 9000, { y: 0.25 })
    expect(keysOf(clipOf(p, a))).toHaveLength(3)
    expect(keyAt(p, clipOf(p, a), US)).toMatchObject({ x: 0.5, y: 0.25 })
    for (const n of [0, US, 2 * US]) removeKey(p, a, n)
    expect(clipOf(p, a).motion).toBeNull()
  })
  it('keeps a preset movement when it turns into keyframes', () => {
    const { p, a } = scene()
    setMotion(p, a, clipMoves['Pan left']!)
    const times = [0, 1, 2.2, 3.96].map((s) => s * US)
    const before = times.map((t) => poseAt(clipOf(p, a), t))
    setKey(p, a, US)
    times.forEach((t, i) => expect(poseAt(clipOf(p, a), t).x).toBeCloseTo(before[i]!.x, 9))
  })
  it('stays on the same picture through trims, splits, copies and transitions', () => {
    const { p, a, b, title } = scene()
    const fill = (id: string) => {
      setKey(p, id, 0.5 * US, { x: 0 })
      setKey(p, id, 3 * US, { x: 1 })
    }
    // Position by source time, which an edit must not change.
    const bySource = (id: string, s: number) => {
      const clip = clipOf(p, id)
      return poseAt(clip, clip.startUs + s * US - clip.inUs).x
    }
    fill(a)
    fill(b)
    const wanted = bySource(a, 2)
    trim(p, a, 'inUs', US)
    expect(bySource(a, 2)).toBeCloseTo(wanted, 9)
    const right = split(p, a, 0.5 * US)!
    expect(bySource(a, 1.4)).toBeCloseTo(bySource(right, 1.4), 9)
    expect(bySource(right, 2)).toBeCloseTo(wanted, 9)
    setDissolve(p, b, US)
    expect(clipOf(p, b).inUs).toBeGreaterThan(0)
    expect(bySource(b, 2)).toBeCloseTo(wanted, 9)
    const copy = duplicate(p, b)!
    setKey(p, copy, 0, { x: 5 })
    expect(bySource(b, 2)).toBeCloseTo(wanted, 9)
    fill(title)
    const before = poseAt(clipOf(p, title), 2 * US).x
    moveEdge(p, title, 'start', US)
    expect(poseAt(clipOf(p, title), 2 * US).x).toBeCloseTo(before, 9)
    readProject(p)
  })
  it('respects locked tracks and undo, and rejects keys out of order', () => {
    const { p, a } = scene()
    const h = edit(history(readProject(p)), (d) => setKey(d, a, US, { scale: 3 }))
    expect(keysOf(clipOf(h.project, a))).toHaveLength(1)
    expect(travel(h).project.sequence).toEqual(p.sequence)
    setKey(p, a, US)
    setKey(p, a, 2 * US)
    const wrong = structuredClone(p)
    keysOf(clipOf(wrong, a)).reverse()
    expect(() => readProject(wrong)).toThrow()
    setTrack(p, p.sequence.tracks[0]!.id, { locked: true })
    const before = structuredClone(p)
    setKey(p, a, 3 * US)
    removeKey(p, a, US)
    setBlend(p, a, 'screen')
    expect(p).toEqual(before)
  })
})
describe('transitions', () => {
  it('keeps the kind when the length changes and passes it to the layer', () => {
    const { p, b } = scene()
    setTransition(p, b, 'wipe')
    expect(clipOf(p, b).dissolve).toBeNull()
    setDissolve(p, b, US)
    setTransition(p, b, 'push')
    setDissolve(p, b, 0.5 * US)
    expect(clipOf(p, b).dissolve?.kind).toBe('push')
    expect(compile(p).videos[0]!.layer(clipOf(p, b).startUs)).toMatchObject({
      kind: 'dissolve',
      transition: 'push',
    })
    readProject(p)
  })
})
