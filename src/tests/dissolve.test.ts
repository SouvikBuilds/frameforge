import { describe, it, expect } from 'vitest'
import { newProject, readProject, uid, type Project } from '../types/project'
import {
  append,
  compile,
  hasJoin,
  relocate,
  remove,
  setDissolve,
  setTrack,
  split,
  trim,
  US,
} from '../engine/timeline'
import { levelAt } from '../engine/audio/fade'
import { edit, history, travel } from '../engine/history'
import { isStaleOutput } from '../storage/local'

function video(p: Project, seconds: number) {
  const id = uid()
  const file = { name: 'a.mp4', mime: 'video/mp4', size: 9, modified: 1, firstUs: 0, codec: 'avc' }
  const audio = { codec: 'aac', channels: 2, rate: 48000 }
  const picture = { width: 640, height: 360, fps: 24 }
  p.assets.push({ kind: 'video', id, storageId: uid(), ...file, ...picture, duration: seconds * US, audio })
  return append(p, id)
}
function scene(...lengths: number[]) {
  const p = newProject()
  const ids = lengths.map((n) => video(p, n))
  return { p, ids }
}
const lane = (p: Project) => compile(p).videos[0]!
const spans = (p: Project) =>
  lane(p).spans.map((s) => [s.from / US, s.to / US, s.sourceIn / US, s.sourceOut / US])

describe('cross-dissolve', () => {
  it('shortens full-length clips by just enough and overlaps real source', () => {
    const { p, ids } = scene(3, 3, 2)
    setDissolve(p, ids[1]!, US)
    expect(spans(p)).toEqual([
      [0, 3, 0, 3],
      [2, 5, 0, 3],
      [5, 7, 0, 2],
    ])
    expect(compile(p).total).toBe(7 * US)
    readProject(p)
  })
  it('uses spare source without changing the timing', () => {
    const { p, ids } = scene(4, 4)
    trim(p, ids[0]!, 'outUs', 3 * US)
    trim(p, ids[1]!, 'inUs', US)
    setDissolve(p, ids[1]!, US)
    expect(compile(p).total).toBe(6 * US)
    expect(spans(p)).toEqual([
      [0, 3.5, 0, 3.5],
      [2.5, 6, 0.5, 4],
    ])
  })
  it('pairs the outgoing and incoming source times at both edges and the middle', () => {
    const { p, ids } = scene(3, 3)
    setDissolve(p, ids[1]!, US)
    const at = (t: number) => compile(p).layers(t * US)[0]!
    expect(at(1.999)).toMatchObject({ kind: 'media', clip: { id: ids[0] } })
    expect(at(2)).toMatchObject({
      kind: 'dissolve',
      progress: 0,
      sourceUs: 0,
      outgoing: { sourceUs: 2 * US },
    })
    expect(at(2.5)).toMatchObject({ progress: 0.5, sourceUs: US / 2, outgoing: { sourceUs: 2.5 * US } })
    expect(at(3)).toMatchObject({ kind: 'media', clip: { id: ids[1] }, sourceUs: US })
    const [a, b] = lane(p).spans
    for (const t of [2.1, 2.5, 2.9]) expect(levelAt(a!, t * US) + levelAt(b!, t * US)).toBeCloseTo(1)
    expect([levelAt(a!, US), levelAt(b!, 4 * US)]).toEqual([1, 1])
  })
  it('keeps neighbouring dissolves apart on a short clip', () => {
    const { p, ids } = scene(5, 2, 5)
    setDissolve(p, ids[1]!, US)
    setDissolve(p, ids[2]!, 20 * US)
    const [, middle] = lane(p).spans
    expect(middle!.lead + middle!.tail).toBeLessThanOrEqual(middle!.end - middle!.start)
    expect(lane(p).playing(middle!.to - 1)).toHaveLength(2)
    for (let t = 0; t < compile(p).total; t += 40000) expect(lane(p).playing(t).length).toBeLessThan(3)
  })
  it('gets shorter or stops when later edits remove its footage or its neighbour', () => {
    const { p, ids } = scene(3, 3)
    setDissolve(p, ids[1]!, US)
    trim(p, ids[1]!, 'inUs', 0.2 * US)
    expect(lane(p).spans[1]!.lead).toBe(0.2 * US)
    relocate(p, ids[1]!, p.sequence.tracks[0]!.id, 9 * US)
    expect(lane(p).spans[1]!.lead).toBe(0)
    expect(hasJoin(lane(p), 1)).toBe(false)
    const other = scene(3, 3, 3)
    setDissolve(other.p, other.ids[2]!, US)
    remove(other.p, other.ids[1]!)
    expect(lane(other.p).spans[1]!.lead).toBe(0)
  })
  it('stays with the right half when the clip in front is split', () => {
    const { p, ids } = scene(3, 3)
    setDissolve(p, ids[1]!, US)
    split(p, ids[0]!, US)
    expect(lane(p).spans.map((s) => s.lead)).toEqual([0, 0, US / 2])
  })
  it('is one undo step and respects locks', () => {
    const { p, ids } = scene(3, 3)
    const h = edit(history(readProject(p)), (d) => setDissolve(d, ids[1]!, US))
    expect(travel(h).project.sequence).toEqual(p.sequence)
    setTrack(p, p.sequence.tracks[0]!.id, { locked: true })
    const before = structuredClone(p)
    setDissolve(p, ids[1]!, US)
    expect(p).toEqual(before)
  })
})
it('removes only export files older than a day', () => {
  const day = 86_400_000
  expect(isStaleOutput('frameforge-output-1', 0, day + 1)).toBe(true)
  expect(isStaleOutput('frameforge-output-1', 0, day)).toBe(false)
  expect(isStaleOutput('frameforge-media', 0, 9 * day)).toBe(false)
})
