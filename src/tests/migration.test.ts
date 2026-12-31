import { describe, it, expect } from 'vitest'
import v1 from './fixtures/project-v1.json'
import v2 from './fixtures/project-v2.json'
import v3 from './fixtures/project-v3.json'
import v4 from './fixtures/project-v4.json'
import v5 from './fixtures/project-v5.json'
import v6 from './fixtures/project-v6.json'
import v7 from './fixtures/project-v7.json'
import v8 from './fixtures/project-v8.json'
import v9 from './fixtures/project-v9.json'
import v10 from './fixtures/project-v10.json'
import v11 from './fixtures/project-v11.json'
import v12 from './fixtures/project-v12.json'
import { newVisual, readProject } from '../types/project'
import { compile, frameUs, sampleTime } from '../engine/timeline'
import { sampleAt } from '../engine/audio/render'

type V1 = typeof v1
// The Phase 1 rules, restated without the current engine: a gapless track of half-open spans.
function phase1(p: V1) {
  let total = 0
  const spans = p.sequence.track.clips.map((clip) => {
    const start = total
    total += clip.outUs - clip.inUs
    return { clip, start, end: total }
  })
  return { spans, total }
}
const paced = (c: object) => {
  const { inUs, outUs } = c as { inUs: number; outUs: number }
  return { durationUs: outUs - inUs, speed: 1, gain: 1, ...c, levels: [], clear: false }
}
const withKind = (assets: object[]) => assets.map((a) => ({ kind: 'video', ...a }))
type Old = { assets: object[]; sequence: { tracks: { type: string; clips: object[] }[] } }
const neutral = { exposure: 0, shadows: 0, midtones: 0, highlights: 0, tint: 0 }
const plainLook = { ...neutral, brightness: 0, contrast: 0, saturation: 0, warmth: 0, fade: 0, vignette: 0 }
const plainText = {
  graphic: null,
  outlineColor: '#000000',
  outline: 0,
  shadow: 0,
  boxColor: '#000000',
  box: 0,
}
/** What a layered project becomes: the same clips with every later feature switched off. */
const current = (old: Old, assets: object[]) => ({
  ...old,
  schemaVersion: 13,
  assets,
  sequence: {
    ...old.sequence,
    tracks: old.sequence.tracks.map((t) => ({
      ...t,
      clips: t.clips.map((c) => {
        if (t.type === 'video') {
          const { dissolve = null } = c as { dissolve?: object | null }
          return {
            motion: null,
            blend: 'normal',
            ...c,
            ...paced(c),
            dissolve: dissolve && { kind: 'dissolve', ...dissolve },
            look: { ...plainLook, ...(c as { look?: object }).look, lut: null, lutAmount: 1 },
            mask: null,
            colors: [],
            effect: null,
          }
        }
        return 'title' in c
          ? { motion: null, ...c, title: { ...plainText, ...(c.title as object) } }
          : { ...c, ...paced(c) }
      }),
    })),
  },
})
const copy = () => structuredClone(v1)

describe('schema 1 migration', () => {
  it('keeps identity, references, canvas, mute state and derived placement', () => {
    const source = copy(),
      p = readProject(source)
    expect(source).toEqual(v1)
    const { sequence, schemaVersion, ...rest } = p
    const { sequence: before, schemaVersion: _, ...expected } = v1
    expect(schemaVersion).toBe(13)
    expect(rest).toEqual({ ...expected, assets: withKind(v1.assets) })
    expect({ id: sequence.id, name: sequence.name }).toEqual({ id: before.id, name: before.name })
    expect(sequence.tracks).toHaveLength(1)
    const { clips, ...track } = sequence.tracks[0]!
    expect(track).toEqual({
      id: before.track.id,
      type: 'video',
      name: 'Video 1',
      muted: true,
      visible: true,
      locked: false,
      solo: false,
      gain: 1,
    })
    expect(clips).toEqual(
      phase1(v1).spans.map(({ clip, start }) => ({
        ...clip,
        startUs: start,
        visual: newVisual(),
        dissolve: null,
        motion: null,
        blend: 'normal',
        ...paced(clip),
        look: { ...plainLook, lut: null, lutAmount: 1 },
        mask: null,
        colors: [],
        effect: null,
      })),
    )
    expect(readProject(JSON.parse(JSON.stringify(p)))).toEqual(p)
  })
  it('selects the same source frame for every output frame, including the last one before each cut', () => {
    const old = phase1(v1),
      t = compile(readProject(copy())),
      { fps } = v1.canvas
    expect(t.total).toBe(old.total)
    const times = old.spans.flatMap((s) => [s.start, s.end - 1])
    for (let i = 0; frameUs(i, fps) < old.total; i++) times.push(frameUs(i, fps))
    for (const time of times) {
      const span = old.spans.find((s) => time >= s.start && time < s.end)!
      const asset = v1.assets.find((a) => a.id === span.clip.assetId)!
      const at = t.evaluate(time)!
      expect(at.clip.id).toBe(span.clip.id)
      expect(sampleTime(at.sourceUs, at.clip.outUs, at.asset.firstUs)).toBe(
        sampleTime(span.clip.inUs + time - span.start, span.clip.outUs, asset.firstUs),
      )
    }
    expect(t.evaluate(old.total)).toBeNull()
  })
  it('keeps audio boundaries and the muted track silent', () => {
    const old = phase1(v1),
      t = compile(readProject(copy()))
    expect(t.lanes[0]!.spans.map((s) => [sampleAt(s.start), sampleAt(s.end)])).toEqual(
      old.spans.map((s) => [sampleAt(s.start), sampleAt(s.end)]),
    )
    expect(t.sound).toBe(false)
    const audible = copy()
    audible.sequence.track.muted = false
    expect(compile(readProject(audible)).sound).toBe(true)
  })
  it('chains from version 0', () => {
    const { muted: _, ...track } = v1.sequence.track
    const p = readProject({ ...v1, schemaVersion: 0, sequence: { ...v1.sequence, track } })
    expect(p.schemaVersion).toBe(13)
    expect(compile(p).videos[0]!.track.muted).toBe(false)
  })
  it('rejects damaged references, extra fields and unsupported versions', () => {
    const lost = copy()
    lost.assets.splice(1, 1)
    expect(() => readProject(lost)).toThrow()
    const range = copy()
    range.sequence.track.clips[4]!.outUs = 7340001
    expect(() => readProject(range)).toThrow()
    expect(() => readProject({ ...v1, extra: 1 })).toThrow()
    expect(() => readProject({ ...v1, schemaVersion: 14 })).toThrow('different editor version')
    expect(() => readProject({ ...v1, schemaVersion: -1 })).toThrow('different editor version')
  })
})

describe('schema 2 migration', () => {
  it('changes only the version of a layered project', () => {
    const p = readProject(structuredClone(v2))
    expect(p).toEqual(current(v2, withKind(v2.assets)))
    const t = compile(p)
    expect(t.videos.map((l) => l.audible)).toEqual([false, true])
    expect(t.layers(3_000_000).map((l) => l.trackIndex)).toEqual([1])
  })
  it('rejects a damaged layered project', () => {
    const p = structuredClone(v2)
    p.assets.splice(0, 1)
    expect(() => readProject(p)).toThrow()
  })
})

describe('schema 3 migration', () => {
  it('marks assets as video and keeps titles', () => {
    const p = readProject(structuredClone(v3))
    expect(p).toEqual(current(v3, withKind(v3.assets)))
    expect(compile(p).spans.filter((s) => s.kind === 'title')).toHaveLength(2)
    expect(() => readProject({ ...v3, assets: withKind(v3.assets) })).toThrow()
  })
})

describe('schema 4 migration', () => {
  it('adds an empty dissolve to video clips and keeps audio', () => {
    const p = readProject(structuredClone(v4))
    expect(p).toEqual(current(v4, v4.assets))
    expect(compile(p).sources.at(-1)!.spans[0]).toMatchObject({ kind: 'audio', clip: { fadeInUs: 500000 } })
  })
})

describe('schema 5 migration', () => {
  it('keeps everything, including the dissolve', () => {
    const p = readProject(structuredClone(v5))
    expect(p).toEqual(current(v5, v5.assets))
    expect(compile(p).videos.some((lane) => lane.spans.some((s) => s.lead > 0))).toBe(true)
  })
})

describe('schema 6 migration', () => {
  it('switches color, movement and title styles off', () => {
    expect(readProject(structuredClone(v6))).toEqual(current(v6, v6.assets))
    expect(() => readProject({ ...v6, schemaVersion: 13 })).toThrow()
  })
})

describe('schema 7 migration', () => {
  it('keeps color, steady movement and title styles, and names the old transition', () => {
    const p = readProject(structuredClone(v7))
    expect(p).toEqual(current(v7, v7.assets))
    expect(JSON.stringify(p)).toContain('"from"')
    expect(() => readProject({ ...v7, schemaVersion: 13 })).toThrow()
  })
})

describe('schema 8 migration', () => {
  it('keeps keyframes, transitions and blend modes, and plays at normal speed and volume', () => {
    const p = readProject(structuredClone(v8))
    expect(p).toEqual(current(v8, v8.assets))
    for (const kept of ['"keys"', '"push"', '"screen"']) expect(JSON.stringify(p)).toContain(kept)
    expect(() => readProject({ ...v8, schemaVersion: 13 })).toThrow()
  })
})

describe('schema 9 migration', () => {
  it('keeps speed and volume and switches the later features off', () => {
    const p = readProject(structuredClone(v9))
    expect(p).toEqual(current(v9, v9.assets))
    expect(JSON.stringify(p)).toContain('"speed":2')
    expect(() => readProject({ ...v9, schemaVersion: 13 })).toThrow()
  })
})

describe('schema 10 migration', () => {
  it('keeps masks, color styles and volume points, and adds no color points', () => {
    const p = readProject(structuredClone(v10))
    const tracks = v10.sequence.tracks.map((t) => ({
      ...t,
      clips: t.clips.map((c) => (t.type === 'video' ? { ...c, colors: [], effect: null } : c)),
    }))
    expect(p).toEqual(withGrade(v10, tracks))
    for (const kept of ['"heart"', '"style:moody"', '"gain":0.5']) expect(JSON.stringify(p)).toContain(kept)
    expect(() => readProject({ ...v10, schemaVersion: 13 })).toThrow()
  })
})

describe('schema 11 migration', () => {
  it('preserves color points, transitions and edits with no effect applied', () => {
    const p = readProject(v11)
    expect(
      compile(p)
        .videos.flatMap((lane) => lane.spans)
        .some((s) => s.clip.colors.length),
    ).toBe(true)
    const tracks = v11.sequence.tracks.map((t) => ({
      ...t,
      clips: t.clips.map((c) => (t.type === 'video' ? { ...c, effect: null } : c)),
    }))
    expect(p).toEqual(withGrade(v11, tracks))
    expect(() => readProject({ ...v11, schemaVersion: 13 })).toThrow()
  })
})

function withGrade(project: Old, tracks: Old['sequence']['tracks']) {
  return {
    ...project,
    schemaVersion: 13,
    sequence: {
      ...project.sequence,
      tracks: tracks.map((track) =>
        track.type !== 'video'
          ? track
          : {
              ...track,
              clips: track.clips.map((clip) => {
                const { look, colors } = clip as { look: object; colors: object[] }
                return {
                  ...clip,
                  look: { ...look, ...neutral },
                  colors: colors.map((c) => ({ ...c, ...neutral })),
                }
              }),
            },
      ),
    },
  }
}
describe('schema 12 migration', () => {
  it('leaves previous grades and effects intact and initializes every color point', () => {
    const p = readProject(v12)
    expect(p).toEqual(withGrade(v12, v12.sequence.tracks))
    expect(readProject(JSON.parse(JSON.stringify(p)))).toEqual(p)
    expect(() => readProject({ ...v12, schemaVersion: 13 })).toThrow()
  })
})
