import { frameColors } from '../engine/renderer/palette'
import { readPack, installPack, starterPack } from '../engine/media/plugins'
import { describe, expect, it } from 'vitest'
import { gradientColors, gradientId, gradientValues, palettes } from '../config/palettes'
import { filterTones } from '../config/effects'
import { soundIds, sounds } from '../config/sounds'
import { soundFile } from '../engine/audio/sfx'
import { edit, history, travel } from '../engine/history'
import { tableOf } from '../engine/renderer/resources'
import { dragRatio, monitorBox, moveLayer, scaleLayer } from '../engine/renderer/monitor'
import {
  addSound,
  addTitle,
  append,
  compile,
  duplicate,
  lookAt,
  setColor,
  setDissolve,
  setEffect,
  setLook,
  setMotion,
  setTrack,
  setTransition,
  setVisual,
  split,
  US,
} from '../engine/timeline'
import { newProject, readProject, uid, videoEffects } from '../types/project'

function scene() {
  const p = newProject()
  const id = uid()
  p.assets.push({
    id,
    storageId: uid(),
    name: 'test.mp4',
    size: 1000,
    modified: 1,
    mime: 'video/mp4',
    kind: 'video',
    codec: 'avc',
    width: 640,
    height: 360,
    fps: 24,
    firstUs: 0,
    duration: 4 * US,
    audio: null,
  })
  const a = append(p, id),
    b = append(p, id)
  return { p, a, b }
}
const first = (p: ReturnType<typeof newProject>) => compile(p).videos[0]!.spans[0]!

describe('palettes and video effects', () => {
  it('maps each neutral stop to the displayed swatch', () => {
    for (const palette of palettes) {
      const { size, data } = tableOf('style:' + palette.id)!
      palette.stops.forEach((stop, i) => {
        const n = ((size - 1) * i) / 4
        const index = 4 * n * (size ** 2 + size + 1)
        expect(
          Buffer.from(data.slice(index, index + 3).map((v) => Math.round(v * 255))).toString('hex'),
        ).toBe(stop.slice(1))
      })
    }
  })
  it('keeps a palette and effect while editing filter points, duplicating and splitting', () => {
    const { p, a } = scene()
    setLook(p, a, { lut: 'style:arctic', lutAmount: 0.6 })
    setEffect(p, a, { kind: 'mirror', strength: 1 })
    setColor(p, a, 0, filterTones('Honey'))
    setColor(p, a, 2 * US, filterTones('Noir'))
    expect(lookAt(first(p).clip, 2 * US)).toMatchObject({
      lut: 'style:arctic',
      lutAmount: 0.6,
      saturation: -1,
    })
    const copy = duplicate(p, a)!
    const other = split(p, a, US)!
    setEffect(p, a, null)
    const layers = compile(readProject(p)).videos[0]!.spans.filter((s) => [copy, other].includes(s.clip.id))
    expect(layers).toHaveLength(2)
    for (const { clip } of layers) expect(clip.effect).toEqual({ kind: 'mirror', strength: 1 })
  })
  it('validates strength and ignores effect changes on locked clips', () => {
    const { p, a } = scene()
    for (const kind of videoEffects) {
      setEffect(p, a, { kind, strength: 0.4 })
      expect(first(readProject(p)).clip.effect).toEqual({ kind, strength: 0.4 })
    }
    setTrack(p, first(p).trackId, { locked: true })
    setEffect(p, a, null)
    expect(first(p).clip.effect?.strength).toBe(0.4)
    first(p).clip.effect!.strength = 1.1
    expect(() => readProject(p)).toThrow()
  })
  it('changes the transition without shortening the clips again', () => {
    const { p, b } = scene()
    setDissolve(p, b, US)
    for (const kind of ['blinds', 'split', 'diagonal'] as const) {
      setTransition(p, b, kind)
      const t = compile(readProject(p))
      expect(t.total).toBe(7 * US)
      expect(t.layers(3.5 * US)[0]).toMatchObject({ transition: kind, progress: 0.5 })
    }
  })
})
describe('monitor transforms', () => {
  it('accounts for motion, crop, anchor and rotation when placing the handles', () => {
    const { p, a } = scene()
    setVisual(p, a, {
      rotation: 30,
      anchorX: 0,
      scale: 0.5,
      crop: { left: 0.25, top: 0, right: 0, bottom: 0 },
    })
    setMotion(p, a, { from: { x: 0, y: 0, scale: 1 }, to: { x: 0.25, y: 0, scale: 2 } })
    const bounds = monitorBox(first(p), 2 * US, p.canvas)!
    expect(bounds.pivot).toEqual({ x: 80, y: 180 })
    expect(bounds.target).toEqual({ x: 160, y: -180, w: 480, h: 360 })
    expect(bounds.scale).toBe(0.75)
    expect(bounds.angle).toBeCloseTo(Math.PI / 6)
    expect(dragRatio(50, 100, -10, -20)).toBeCloseTo(0.8)
    expect(dragRatio(50, 100, -100, 50)).toBe(1)
    expect(dragRatio(0, 0, 500, 100)).toBe(1)
  })
  it('merges a resize into one undo, respects locks, and keeps position edits relative to drag start', () => {
    const { p } = scene()
    const span = first(p)
    let h = history(p)
    for (const scale of [0.7, 0.65, 0.5]) h = edit(h, (d) => scaleLayer(d, span, scale), 'resize')
    expect(first(h.project).clip.visual.scale).toBe(0.5)
    expect(travel(h).project.sequence).toEqual(p.sequence)
    h = edit(h, (d) => moveLayer(d, span, 0.3, 0.05))
    h = edit(h, (d) => moveLayer(d, span, 0.4, -0.1))
    expect(first(h.project).clip.visual).toMatchObject({ x: 0.4, y: -0.1, scale: 0.5 })
    h = edit(h, (d) => setTrack(d, span.trackId, { locked: true }))
    expect(edit(h, (d) => scaleLayer(d, span, 2))).toBe(h)
  })
  it('scales shapes proportionally and clamps title positions', () => {
    const { p } = scene()
    const id = addTitle(p, 0, undefined, {
      graphic: { kind: 'rectangle', width: 0.8, height: 0.2, assetId: null },
    })
    const s = compile(p).spans.find((span) => span.clip.id === id)!
    if (s.kind !== 'title') throw Error()
    scaleLayer(p, s, 9)
    moveLayer(p, s, 4, -6)
    expect(s.clip.title).toMatchObject({ graphic: { width: 10, height: 2.5 }, x: 2, y: -2 })
    readProject(p)
  })
})
describe('offline sounds', () => {
  it('produces repeatable mono WAVs with the advertised durations and quiet ends', async () => {
    for (const id of soundIds) {
      const bytes = await soundFile(id).arrayBuffer()
      const data = new DataView(bytes)
      expect(Buffer.from(bytes).subarray(0, 4).toString()).toBe('RIFF')
      expect(data.getUint16(22, true)).toBe(1)
      expect(data.getUint32(24, true)).toBe(48000)
      const samples = new Int16Array(bytes, 44)
      expect(samples.length).toBe(Math.round(sounds[id].seconds * 48000))
      expect(samples[0]).toBe(0)
      expect(samples.at(-1)).toBe(0)
      expect(samples.some((v) => Math.abs(v) > 1000)).toBe(true)
      expect(Buffer.from(bytes).equals(Buffer.from(await soundFile(id).arrayBuffer()))).toBe(true)
    }
  })
  it('lays sounds at the playhead, finding space on another unlocked track when needed', () => {
    const { p } = scene()
    const id = uid()
    p.assets.push({
      kind: 'audio',
      id,
      storageId: uid(),
      sfx: 'whoosh',
      name: 'whoosh.wav',
      mime: 'audio/wav',
      firstUs: 0,
      size: soundFile('whoosh').size,
      modified: 0,
      duration: 800000,
      audio: { codec: 'pcm-s16', rate: 48000, channels: 1 },
    })
    addSound(p, id, US)
    addSound(p, id, US)
    addSound(p, id, 2 * US)
    const lanes = compile(readProject(p)).sources.filter((lane) => lane.type === 'audio')
    expect(lanes).toHaveLength(2)
    expect(lanes.flatMap((l) => l.spans.map((s) => s.start)).sort()).toEqual([US, US, 2 * US])
    lanes.forEach((l) => setTrack(p, l.track.id, { locked: true }))
    addSound(p, id, 0)
    expect(compile(p).sources.filter((l) => l.type === 'audio')).toHaveLength(3)
  })
})

describe('effect packs', () => {
  const file = (data: unknown) => new Blob([JSON.stringify(data)])
  it('installs the sample and embeds its operations in portable clips', async () => {
    const pack = await readPack(file(starterPack))
    expect(installPack([], pack)).toEqual([starterPack])
    expect(() => installPack([pack], pack)).toThrow('already installed')
    for (const effect of pack.effects) {
      const { p, a } = scene()
      const h = edit(history(p), (d) => setEffect(d, a, effect))
      const restored = readProject(JSON.parse(JSON.stringify(h.project)))
      expect(first(restored).clip.effect).toEqual(effect)
      expect(first(travel(h).project).clip.effect).toBeNull()
      first(restored).clip.effect!.strength = -0.1
      expect(() => readProject(restored)).toThrow()
    }
  })
  it('rejects executable fields, bad coefficients, duplicate names and excessive input', async () => {
    const fx = starterPack.effects[0]!
    for (const patch of [
      { url: 'https://example.org' },
      { code: 'noop' },
      { matrix: [1] },
      { kernel: [1, 2, 3] },
      { strength: 1.5 },
      { kernel: Array(9).fill(17) },
    ]) {
      await expect(readPack(file({ ...starterPack, effects: [{ ...fx, ...patch }] }))).rejects.toThrow(
        'Invalid effect pack',
      )
    }
    await expect(readPack(file({ ...starterPack, effects: [fx, fx] }))).rejects.toThrow()
    await expect(readPack(new Blob(['{']))).rejects.toThrow()
    await expect(readPack(new Blob([new Uint8Array(130 * 1024)]))).rejects.toThrow('128 KB')
  })
})

describe('custom palettes', () => {
  it('samples by color and orders the five stops by luminance', () => {
    const pixels = new Uint8ClampedArray([
      0, 255, 0, 255, 0, 0, 0, 255, 255, 255, 255, 255, 255, 0, 0, 255, 0, 0, 255, 255, 0, 255, 0, 255,
    ])
    const stops = frameColors(pixels)
    expect(stops).toEqual(['#000000', '#0000ff', '#ff0000', '#00ff00', '#ffffff'])
    expect(gradientColors(gradientId(stops))).toEqual(stops)
    expect(gradientValues(gradientId(stops))).toEqual([0, 0, 0, 0, 0, 1, 1, 0, 0, 0, 1, 0, 1, 1, 1])
    expect(frameColors(new Uint8ClampedArray([10, 20, 30, 255]))).toEqual(Array(5).fill('#0a141e'))
  })
  it('retains a custom gradient after removing its project swatches', () => {
    const { p, a } = scene()
    const stops = [...palettes[0].stops]
    p.palettes = [{ name: 'Ember copy', stops }]
    const lut = gradientId(stops)
    setLook(p, a, { lut, lutAmount: 0.3 })
    expect(readProject(p).palettes).toEqual(p.palettes)
    p.palettes = []
    expect(first(readProject(p)).clip.look.lut).toBe(lut)
    setLook(p, a, { lut: lut.slice(0, -1) })
    expect(() => readProject(p)).toThrow()
    setLook(p, a, { lut: null })
    p.palettes = [{ name: 'Incomplete', stops: stops.slice(0, 2) }]
    expect(() => readProject(p)).toThrow()
  })
})
