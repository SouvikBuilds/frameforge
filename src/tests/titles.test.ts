import { describe, it, expect } from 'vitest'
import { newProject, newTitle, readProject, type Project } from '../types/project'
import {
  addTitle,
  addTrack,
  compile,
  duplicate,
  relocate,
  remove,
  removeTrack,
  setTitle,
  setTrack,
  split,
  moveEdge,
  US,
} from '../engine/timeline'
import { edit, history, travel } from '../engine/history'
import { animate, wrap } from '../engine/renderer/title'

const spans = (p: Project) =>
  compile(p)
    .spans.filter((s) => s.kind === 'title')
    .map((s) => [s.start / US, s.end / US])
function pair() {
  const p = newProject()
  const a = addTitle(p, 0),
    b = addTitle(p, 6 * US)
  return { p, a, b, track: p.sequence.tracks[1]!.id }
}
describe('title clips', () => {
  it('creates one track on top and places titles in free space', () => {
    const { p } = pair()
    expect(p.sequence.tracks.map((t) => t.type)).toEqual(['video', 'title'])
    expect(spans(p)).toEqual([
      [0, 4],
      [6, 10],
    ])
    addTitle(p, US)
    expect(spans(p)).toEqual([
      [0, 4],
      [6, 10],
      [10, 14],
    ])
    addTrack(p)
    expect(p.sequence.tracks.map((t) => t.name)).toEqual(['Video 1', 'Video 2', 'Titles 1'])
    readProject(p)
  })
  it('trims against neighbours and never shifts another title', () => {
    const { p, a, b } = pair()
    moveEdge(p, a, 'end', 9 * US)
    moveEdge(p, b, 'end', 8 * US)
    expect(spans(p)).toEqual([
      [0, 6],
      [6, 8],
    ])
    moveEdge(p, a, 'end', 0)
    moveEdge(p, b, 'start', US)
    expect(spans(p)[1]).toEqual([1, 8])
    expect(compile(p).lanes[1]!.spans[0]!.end).toBe(33333)
    remove(p, a)
    expect(spans(p)).toEqual([[1, 8]])
    const copy = duplicate(p, b)!
    setTitle(p, copy, { text: 'Second' })
    expect(spans(p)).toEqual([
      [1, 8],
      [8, 15],
    ])
    expect(compile(p).layers(2 * US)[0]).toMatchObject({ localUs: US, clip: { title: newTitle() } })
  })
  it('splits without replaying animations at the cut', () => {
    const { p, a } = pair()
    split(p, a, US)
    const [left, right] = compile(p).layers(0).concat(compile(p).layers(US))
    expect(left).toMatchObject({ clip: { title: { enter: { type: 'fade' }, exit: { type: 'none' } } } })
    expect(right).toMatchObject({ clip: { title: { enter: { type: 'none' }, exit: { type: 'fade' } } } })
    expect(spans(p)).toEqual([
      [0, 1],
      [1, 4],
      [6, 10],
    ])
  })
  it('stays on title tracks and respects locks and the required video track', () => {
    const { p, a, track } = pair()
    relocate(p, a, p.sequence.tracks[0]!.id, 0)
    removeTrack(p, p.sequence.tracks[0]!.id)
    expect(p.sequence.tracks).toHaveLength(2)
    setTrack(p, track, { locked: true })
    const before = structuredClone(p)
    setTitle(p, a, { text: 'no' })
    moveEdge(p, a, 'end', US)
    relocate(p, a, track, 20 * US)
    split(p, a, US)
    expect(p).toEqual(before)
    addTitle(p, 0)
    expect(p.sequence.tracks.at(-1)!.name).toBe('Titles 2')
    expect(compile(p).layers(US)).toHaveLength(2)
  })
  it('merges typing into one undo step', () => {
    const { p, a } = pair()
    let h = history(readProject(p))
    for (const text of ['K', 'Ke', 'Keep']) h = edit(h, (d) => setTitle(d, a, { text }), 'text1')
    h = edit(h, (d) => setTitle(d, a, { text: 'Keep going' }), 'text2')
    expect(h.past).toHaveLength(2)
    const back = travel(travel(h))
    expect(back.project.sequence).toEqual(p.sequence)
    expect(travel(back, true).project.sequence).toEqual(travel(h).project.sequence)
  })
  it('rejects invalid title data', () => {
    const { p, a } = pair()
    setTitle(p, a, { color: 'red' })
    expect(() => readProject(p)).toThrow()
  })
})
describe('title drawing', () => {
  const measure = (s: string) => s.length
  it('wraps words, keeps typed breaks and breaks long words', () => {
    expect(wrap('Stay hungry, stay foolish', 12, measure)).toEqual(['Stay hungry,', 'stay foolish'])
    expect(wrap('One\n\nTwo', 12, measure)).toEqual(['One', '', 'Two'])
    expect(wrap('go abcdefgh on', 5, measure)).toEqual(['go', 'abcde', 'fgh', 'on'])
  })
  it('animates only at the edges and shrinks to fit short clips', () => {
    const title = {
      ...newTitle(),
      enter: { type: 'slide' as const, us: US },
      exit: { type: 'zoom' as const, us: US },
    }
    expect(animate(title, 0, 4 * US)).toMatchObject({ opacity: 0, shift: 1 })
    expect(animate(title, 2 * US, 4 * US)).toEqual({ opacity: 1, shift: 0, scale: 1, words: 1 })
    const late = animate(title, 3.5 * US, 4 * US)
    expect(late.opacity).toBeCloseTo(0.875)
    expect(late.scale).toBeCloseTo(0.95)
    expect(animate(title, 0.5 * US, US).opacity).toBe(1)
  })
})
