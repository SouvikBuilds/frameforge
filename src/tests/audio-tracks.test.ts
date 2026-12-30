import { newLook } from '../config/effects'
import { describe, it, expect } from 'vitest'
import { newProject, newVisual, readProject, uid, type Project } from '../types/project'
import {
  addAudio,
  addTrack,
  append,
  compile,
  moveEdge,
  relocate,
  remove,
  setFades,
  setTrack,
  split,
  US,
} from '../engine/timeline'
import { fadeGain } from '../engine/audio/fade'
import { mix } from '../engine/audio/render'

function song(p: Project, seconds: number) {
  const id = uid()
  const file = { name: seconds + '.mp3', mime: 'audio/mpeg', size: 9, modified: 1, firstUs: 0 }
  const audio = { codec: 'mp3', channels: 2, rate: 44100 }
  p.assets.push({ kind: 'audio', id, storageId: uid(), ...file, duration: seconds * US, audio })
  return id
}
const spans = (p: Project) =>
  compile(p)
    .spans.filter((s) => s.kind === 'audio')
    .map((s) => [s.start / US, s.end / US, s.clip.inUs / US])
function scene() {
  const p = newProject(),
    asset = song(p, 5)
  const a = addAudio(p, asset, US),
    b = addAudio(p, asset, 8 * US)
  return { p, asset, a, b, track: p.sequence.tracks[0]!.id }
}
describe('audio tracks', () => {
  it('creates a track below the picture and counts towards sound and duration', () => {
    const { p } = scene()
    addTrack(p, 'audio')
    expect(p.sequence.tracks.map((t) => t.name)).toEqual(['Audio 2', 'Audio 1', 'Video 1'])
    const t = compile(p)
    expect([t.total, t.sound, t.layers(2 * US)]).toEqual([13 * US, true, []])
    expect(t.evaluate(2 * US)).toBeNull()
    readProject(p)
  })
  it('moves edges within the source and neighbours without shifting anything else', () => {
    const { p, a, b } = scene()
    moveEdge(p, a, 'start', 3 * US)
    expect(spans(p)).toEqual([
      [3, 6, 2],
      [8, 13, 0],
    ])
    moveEdge(p, a, 'start', 0)
    expect(spans(p)[0]).toEqual([1, 6, 0])
    moveEdge(p, a, 'end', 99 * US)
    expect(spans(p)[0]).toEqual([1, 6, 0])
    relocate(p, a, p.sequence.tracks[0]!.id, 2.5 * US)
    moveEdge(p, b, 'start', 9 * US)
    moveEdge(p, b, 'start', 0)
    expect(spans(p)).toEqual([
      [2.5, 7.5, 0],
      [8, 13, 0],
    ])
    remove(p, a)
    expect(spans(p)).toEqual([[8, 13, 0]])
  })
  it('splits at the right source position and keeps only the outer fades', () => {
    const { p, a } = scene()
    setFades(p, a, { fadeInUs: US, fadeOutUs: US })
    split(p, a, 2 * US)
    expect(spans(p).slice(0, 2)).toEqual([
      [1, 3, 0],
      [3, 6, 2],
    ])
    const clips = compile(p).spans.flatMap((s) => (s.kind === 'audio' ? s.clip : []))
    expect(clips.slice(0, 2).map((c) => [c.fadeInUs, c.fadeOutUs])).toEqual([
      [US, 0],
      [0, US],
    ])
  })
  it('shares solo with video tracks and respects locks and types', () => {
    const { p, a, asset, track } = scene()
    const heard = () => compile(p).sources.map((l) => l.audible)
    setTrack(p, track, { solo: true })
    expect(heard()).toEqual([false, true])
    setTrack(p, track, { solo: false, locked: true })
    const before = structuredClone(p)
    setFades(p, a, { fadeInUs: 1 })
    moveEdge(p, a, 'end', 2 * US)
    remove(p, a)
    expect(p).toEqual(before)
    expect(() => append(p, asset)).toThrow()
    addAudio(p, asset, 0)
    expect(p.sequence.tracks[0]!.name).toBe('Audio 2')
  })
  it('rejects an audio file on a video track', () => {
    const { p, asset } = scene()
    const video = compile(p).videos[0]!.track
    video.clips.push({
      id: uid(),
      assetId: asset,
      startUs: 0,
      inUs: 0,
      outUs: US,
      visual: newVisual(),
      dissolve: null,
      look: newLook(),
      colors: [],
      motion: null,
      blend: 'normal',
      durationUs: 4 * US,
      speed: 1,
      gain: 1,
      levels: [],
      clear: false,
      mask: null,
      effect: null,
    })
    expect(() => readProject(p)).toThrow('Invalid clip source')
  })
})
describe('fades', () => {
  it('rises and falls linearly and shrinks to fit', () => {
    const fades = { fadeInUs: 2 * US, fadeOutUs: US }
    expect([0, 1, 2, 5, 9.5, 10].map((s) => fadeGain(s * US, 10 * US, fades))).toEqual([0, 0.5, 1, 1, 0.5, 0])
    expect(fadeGain(US, 1.5 * US, fades)).toBe(1)
    expect(fadeGain(0, US, { fadeInUs: 0, fadeOutUs: 0 })).toBe(1)
  })
  it('applies the envelope from the start of the part in the mixer', async () => {
    async function* open() {
      yield new Float32Array(2 * 4000).fill(1)
    }
    const envelope = (i: number) => i / 4000
    const out: number[] = []
    for await (const { samples } of mix([{ start: 1000, end: 5000, gain: 0.5, envelope, open }], 5000))
      out.push(...samples)
    expect([out[2 * 1000], out[2 * 3000], out[2 * 3000 + 1]]).toEqual([0, 0.25, 0.25])
  })
})
