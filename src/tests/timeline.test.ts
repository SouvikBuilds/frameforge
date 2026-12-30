import { describe, it, expect } from 'vitest'
import { newProject, readProject, uid } from '../types/project'
import {
  append,
  compile,
  frameAt,
  frameCount,
  frameUs,
  parseSourceTime,
  sampleTime,
  remove,
  reorder,
  split,
  timecode,
  trim,
  US,
} from '../engine/timeline'
import { edit, history, travel } from '../engine/history'
function fixture(fps = 30, duration = 5 * US) {
  const p = newProject(),
    id = uid()
  p.assets.push({
    kind: 'video',
    id,
    storageId: uid(),
    name: 'fixture.mp4',
    mime: 'video/mp4',
    width: 640,
    height: 360,
    duration,
    firstUs: 0,
    fps,
    size: 1234,
    modified: 20,
    codec: 'avc',
    audio: null,
  })
  const clip = append(p, id)
  return { p, clip }
}
function legacyTrack(p: ReturnType<typeof newProject>) {
  const { id, name, type, clips } = compile(p).videos[0]!.track
  return {
    id,
    name,
    type,
    clips: clips.map(({ id, assetId, inUs, outUs }) => ({ id, assetId, inUs, outUs })),
  }
}
describe('source trim input', () => {
  it('keeps plain seconds and accepts optional units and decimal commas', () => {
    for (const text of ['0.5', '.5s', ' 0,5 S ', '5e-1']) expect(parseSourceTime(text, 0)).toBe(500000)
    expect(parseSourceTime('0.541667', 24)).toBe(541667)
  })
  it('rounds absolute source offsets once, including fractional rates', () => {
    expect(parseSourceTime('0f', 24)).toBe(0)
    expect(parseSourceTime(' 13 F ', 24)).toBe(541667)
    expect(parseSourceTime('13f', 30)).toBe(433333)
    expect(parseSourceTime('30000f', 30000 / 1001)).toBe(1001 * US)
  })
  it('rejects malformed offsets, unsafe times and missing frame rates', () => {
    for (const text of [
      '',
      ' ',
      '-1',
      '-1f',
      '1.5f',
      '13ff',
      '1s2f',
      '0x10',
      'NaN',
      '1e99',
      '9'.repeat(30) + 'f',
    ])
      expect(parseSourceTime(text, 24)).toBeNull()
    for (const fps of [0, -1, NaN, Infinity]) expect(parseSourceTime('13f', fps)).toBeNull()
  })
  it('respects the source rate and the exclusive Out edge in a 30 fps project', () => {
    const { p, clip } = fixture(24, frameUs(224, 24))
    p.canvas.fps = 30
    const source = p.assets[0]!
    if (source.kind !== 'video') throw Error('Expected a video fixture')
    const time = parseSourceTime('13f', source.fps)!
    trim(p, clip, 'inUs', time)
    expect(compile(p).evaluate(0)?.sourceUs).toBe(541667)
    expect(frameCount(compile(p).total, 24)).toBe(211)
    trim(p, clip, 'inUs', 0)
    trim(p, clip, 'outUs', time)
    expect(frameCount(compile(p).total, 24)).toBe(13)
    expect(compile(p).evaluate(time)).toBeNull()
  })
})
describe('timeline', () => {
  it('converts absolute frames with no accumulated drift', () => {
    expect(frameUs(108000, 30)).toBe(3600 * US)
    for (const fps of [24, 25, 30, 60])
      for (const n of [0, 1, 70, 120193, 999999]) expect(frameAt(frameUs(n, fps), fps)).toBe(n)
    expect(timecode(US * 61 + frameUs(7, 30), 30)).toBe('00:01:01:07')
  })
  it('samples on the correct side of fractional source timestamps', () => {
    for (const fps of [24, 30, 60])
      for (let i = 0; i < 100; i++) {
        const source = sampleTime(frameUs(i, fps), 10 * US, 0)
        expect(Math.floor(source * fps)).toBe(i)
      }
    expect(sampleTime(999999, US, 0)).toBeLessThan(1)
  })
  it('uses half-open intervals and trims the correct underlying frames', () => {
    const { p, clip } = fixture()
    trim(p, clip, 'inUs', US)
    trim(p, clip, 'outUs', US * 4)
    const right = split(p, clip, US)!
    const t = compile(p)
    expect(t.total).toBe(3 * US)
    expect(t.evaluate(US - 1)?.sourceUs).toBe(2 * US - 1)
    expect(t.evaluate(US)?.clip.id).toBe(right)
    expect(t.evaluate(US)?.sourceUs).toBe(US * 2)
    expect(t.evaluate(3 * US)).toBeNull()
    expect(t.evaluate(-1)).toBeNull()
  })
  it('moves the replay cut by 12 frames after trimming half a second at 24 fps', () => {
    const { p, clip } = fixture(24, frameUs(224, 24))
    const replay = split(p, clip, frameUs(112, 24))
    trim(p, clip, 'inUs', US / 2)
    const timeline = compile(p)
    expect(frameCount(timeline.total, 24)).toBe(212)
    expect(timeline.evaluate(frameUs(99, 24))?.clip.id).toBe(clip)
    const cut = timeline.evaluate(frameUs(100, 24))
    expect(cut?.clip.id).toBe(replay)
    expect(cut?.sourceUs).toBe(frameUs(112, 24))
  })
  it('clamps invalid trims and disallows empty splits', () => {
    const { p, clip } = fixture()
    trim(p, clip, 'inUs', -1)
    trim(p, clip, 'outUs', 8 * US)
    expect(split(p, clip, 0)).toBeUndefined()
    expect(split(p, clip, 5 * US)).toBeUndefined()
    trim(p, clip, 'inUs', 10 * US)
    expect(compile(p).total).toBe(frameUs(1, 30))
  })
  it('reorders segments and ripples on deletion', () => {
    const { p, clip } = fixture()
    const b = split(p, clip, 2 * US)!
    reorder(p, b, 0)
    expect(compile(p).evaluate(0)?.sourceUs).toBe(2 * US)
    remove(p, b)
    expect(compile(p).total).toBe(2 * US)
    expect(compile(p).evaluate(0)?.sourceUs).toBe(0)
  })
})
describe('project', () => {
  it('serializes without binaries and migrates version 0', () => {
    const { p } = fixture()
    expect(readProject(JSON.parse(JSON.stringify(p)))).toEqual(p)
    expect(
      readProject({
        ...p,
        schemaVersion: 0,
        assets: p.assets.map((a) => Object.fromEntries(Object.entries(a).filter(([k]) => k !== 'kind'))),
        sequence: { id: p.sequence.id, name: p.sequence.name, track: legacyTrack(p) },
      }),
    ).toEqual(p)
  })
  it('rejects unknown versions, fields, references and illegal ranges', () => {
    const { p } = fixture()
    expect(() => readProject({ ...p, schemaVersion: 12 })).toThrow()
    expect(() => readProject({ ...p, url: 'bad' })).toThrow()
    expect(() => readProject({ ...p, assets: [] })).toThrow()
    compile(p).videos[0]!.track.clips[0]!.outUs = 5 * US + 1
    expect(() => readProject(p)).toThrow()
  })
  it('groups commands, bounds history and discards redo on a new edit', () => {
    const { p, clip } = fixture()
    let h = edit(history(p), (d) => {
      trim(d, clip, 'inUs', US)
      split(d, clip, US)
    })
    const back = travel(h)
    expect(back.project.sequence).toEqual(p.sequence)
    expect(travel(back, true).project.sequence).toEqual(h.project.sequence)
    expect(
      edit(back, (d) => {
        d.name = 'B'
      }).future,
    ).toHaveLength(0)
    for (let i = 0; i < 100; i++)
      h = edit(h, (d) => {
        d.name = String(i)
      })
    expect(h.past).toHaveLength(80)
  })
})
