import { describe, it, expect } from 'vitest'
import { newProject, readProject, uid, type Project } from '../types/project'
import {
  addTrack,
  append,
  clipEnd,
  compile,
  duplicate,
  freeStart,
  relocate,
  remove,
  removeTrack,
  reorder,
  setTrack,
  setVisual,
  snap,
  split,
  trim,
  US,
} from '../engine/timeline'
import { edit, history, travel } from '../engine/history'

function source(p: Project, seconds: number, audio = true) {
  const id = uid()
  p.assets.push({
    kind: 'video',
    id,
    storageId: uid(),
    name: seconds + '.mp4',
    mime: 'video/mp4',
    width: 640,
    height: 360,
    duration: seconds * US,
    firstUs: 0,
    fps: 30,
    size: 1234,
    modified: 20,
    codec: 'avc',
    audio: audio ? { codec: 'aac', channels: 2, rate: 48000 } : null,
  })
  return id
}
/** 5 s on V1 and 2 s on V2 starting at 1 s. */
function layered() {
  const p = newProject()
  const long = source(p, 5),
    short = source(p, 2)
  addTrack(p)
  const [v1, v2] = p.sequence.tracks.map((t) => t.id) as [string, string]
  const base = append(p, long, v1)
  const top = append(p, short, v2, US)
  return { p, long, short, v1, v2, base, top }
}
const ids = (p: Project, t: number) =>
  compile(p)
    .layers(t)
    .map((l) => l.clip.id)
const starts = (p: Project, track = 0) => p.sequence.tracks[track]!.clips.map((c) => c.startUs / US)

describe('layers', () => {
  it('stacks later tracks on top with half-open overlap edges', () => {
    const { p, base, top } = layered()
    expect(ids(p, US - 1)).toEqual([base])
    expect(ids(p, US)).toEqual([base, top])
    expect(ids(p, 3 * US - 1)).toEqual([base, top])
    expect(ids(p, 3 * US)).toEqual([base])
    expect(ids(p, 5 * US)).toEqual([])
    expect(compile(p).evaluate(2 * US)).toMatchObject({ sourceUs: US, trackIndex: 1 })
    readProject(p)
  })
  it('evaluates gaps as empty and takes the duration from the latest clip end', () => {
    const { p, v2, base, top } = layered()
    relocate(p, top, v2, 7 * US)
    expect(compile(p).total).toBe(9 * US)
    expect(ids(p, 6 * US)).toEqual([])
    expect(compile(p).evaluate(6 * US)).toBeNull()
    remove(p, base)
    expect(ids(p, 0)).toEqual([])
    expect(compile(p).total).toBe(9 * US)
  })
  it('hides picture without changing sound or duration', () => {
    const { p, v2, base, top } = layered()
    setTrack(p, v2, { visible: false })
    expect(ids(p, 2 * US)).toEqual([base])
    expect(compile(p).videos[1]!.audible).toBe(true)
    relocate(p, top, v2, 9 * US)
    expect(compile(p).total).toBe(11 * US)
  })
  it('applies solo across tracks and lets mute win', () => {
    const { p, v1, v2 } = layered()
    const heard = () => compile(p).videos.map((l) => l.audible)
    expect(heard()).toEqual([true, true])
    setTrack(p, v2, { solo: true })
    expect(heard()).toEqual([false, true])
    setTrack(p, v2, { muted: true })
    expect(heard()).toEqual([false, false])
    expect(compile(p).sound).toBe(false)
    setTrack(p, v1, { solo: true })
    expect(heard()).toEqual([true, false])
  })
})
describe('placement', () => {
  it('finds the nearest free gap and never overlaps', () => {
    const { p, short, v1 } = layered()
    const clips = () => p.sequence.tracks[0]!.clips
    expect(freeStart(clips(), 2 * US, US)).toBe(5 * US)
    append(p, short, v1, 8 * US)
    expect(starts(p)).toEqual([0, 8])
    expect(freeStart(clips(), 2 * US, 5.5 * US)).toBe(5.5 * US)
    expect(freeStart(clips(), 2 * US, 7 * US)).toBe(6 * US)
    expect(freeStart(clips(), 4 * US, 6 * US)).toBe(10 * US)
    expect(freeStart([], US, -5)).toBe(0)
  })
  it('moves between tracks as one reversible edit and leaves the rest in place', () => {
    const { p, v1, v2, base, top } = layered()
    const start = history(readProject(p))
    const moved = edit(start, (d) => relocate(d, top, v1, 6 * US))
    expect(moved.past).toHaveLength(1)
    expect(starts(moved.project)).toEqual([0, 6])
    expect(moved.project.sequence.tracks[1]!.clips).toEqual([])
    expect(travel(moved).project.sequence).toEqual(p.sequence)
    expect(travel(travel(moved), true).project.sequence).toEqual(moved.project.sequence)
    expect(edit(start, (d) => relocate(d, top, v2, US))).toBe(start)
    relocate(p, base, v2, 0)
    expect(starts(p, 1)).toEqual([1, 3])
  })
  it('snaps the closest edge only inside the threshold', () => {
    expect(snap([100, 300], [0, 310, 95], 20)).toBe(-5)
    expect(snap([100, 300], [130], 20)).toBe(0)
  })
  it('ripples trims, deletes and duplicates on one track while keeping gaps', () => {
    const { p, short, v1, base, top } = layered()
    const second = append(p, short, v1, 8 * US)
    trim(p, base, 'outUs', 4 * US)
    expect(starts(p)).toEqual([0, 7])
    trim(p, base, 'inUs', US)
    expect(starts(p)).toEqual([0, 6])
    duplicate(p, base)
    expect(starts(p)).toEqual([0, 3, 9])
    reorder(p, second, 0)
    expect(p.sequence.tracks[0]!.clips[0]!.id).toBe(second)
    expect(starts(p)).toEqual([0, 2, 8])
    remove(p, second)
    expect(starts(p)).toEqual([0, 6])
    remove(p, base, true)
    expect(p.sequence.tracks[0]!.clips).toHaveLength(1)
    expect(starts(p, 1)).toEqual([1])
    expect(ids(p, US)).toContain(top)
    readProject(p)
  })
  it('splits a layer without touching other tracks and copies its transform', () => {
    const { p, base, top } = layered()
    setVisual(p, top, { opacity: 0.4 })
    const right = split(p, top, US)!
    expect(starts(p, 1)).toEqual([1, 2])
    setVisual(p, right, { opacity: 0.9 })
    expect(compile(p).videos[1]!.spans.map((s) => s.clip.visual.opacity)).toEqual([0.4, 0.9])
    expect(p.sequence.tracks[0]!.clips.map((c) => c.id)).toEqual([base])
    expect(clipEnd(p.sequence.tracks[1]!.clips[1]!)).toBe(3 * US)
  })
})
describe('track rules', () => {
  it('blocks every clip command on a locked track', () => {
    const { p, short, v1, v2, base, top } = layered()
    setTrack(p, v2, { locked: true })
    const before = structuredClone(p)
    split(p, top, US)
    trim(p, top, 'inUs', US)
    remove(p, top)
    remove(p, top, true)
    duplicate(p, top)
    relocate(p, top, v1, 9 * US)
    relocate(p, base, v2, 9 * US)
    setVisual(p, top, { opacity: 0 })
    removeTrack(p, v2)
    expect(() => append(p, short, v2)).toThrow('Unlock')
    expect(p).toEqual(before)
    setTrack(p, v1, { locked: true })
    expect(() => append(p, short)).toThrow('Unlock')
  })
  it('keeps one track, caps the count and removes a track with undo', () => {
    const { p, v2 } = layered()
    const h = edit(history(readProject(p)), (d) => removeTrack(d, v2))
    expect(h.project.sequence.tracks).toHaveLength(1)
    expect(travel(h).project.sequence).toEqual(p.sequence)
    const one = newProject()
    removeTrack(one, one.sequence.tracks[0]!.id)
    expect(one.sequence.tracks).toHaveLength(1)
    for (let i = 0; i < 7; i++) addTrack(one)
    expect(one.sequence.tracks.at(-1)!.name).toBe('Video 8')
    expect(() => addTrack(one)).toThrow()
  })
  it('rejects overlapping, unordered and invisible-crop documents', () => {
    const overlap = layered().p
    append(overlap, overlap.assets[1]!.id, overlap.sequence.tracks[0]!.id)
    overlap.sequence.tracks[0]!.clips[1]!.startUs -= 1
    expect(() => readProject(overlap)).toThrow('overlap')
    const { p, top } = layered()
    setVisual(p, top, { crop: { left: 0.6, right: 0.4, top: 0, bottom: 0 } })
    expect(() => readProject(p)).toThrow('Crop')
  })
})
