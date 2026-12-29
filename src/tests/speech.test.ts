import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { edit, history, travel } from '../engine/history'
import { captions, captionStyle } from '../engine/speech/captions'
import { runtime } from '../engine/speech/models'
import { pieces, SPEECH_RATE, spread, unstick, type Word } from '../engine/speech/pieces'
import { addCaptions, compile, setTitle, styleTrack } from '../engine/timeline'
import { newProject, readProject } from '../types/project'

/** A tone in the given seconds, with quiet noise in between. */
function sound(seconds: number, ...loud: [number, number][]) {
  return Float32Array.from({ length: seconds * SPEECH_RATE }, (_, i) => {
    const t = i / SPEECH_RATE
    const on = loud.some(([from, to]) => t >= from && t < to)
    return Math.sin(i * 0.17) * (on ? 0.2 : 0.0004)
  })
}
const seconds = (list: ReturnType<typeof pieces>) =>
  list.map(({ start, end }) => [start / SPEECH_RATE, end / SPEECH_RATE])
const word = (text: string, from: number, to: number): Word => ({
  text,
  startUs: from * 1e6,
  endUs: to * 1e6,
})

describe('speech pieces', () => {
  it('leaves silence out and joins short pauses', () => {
    const list = seconds(pieces(sound(12, [1, 2], [2.2, 3], [8, 9]), 10, 0.35))
    expect(list).toHaveLength(2)
    for (const [i, [from, to]] of [
      [1, 3],
      [8, 9],
    ].entries()) {
      expect(Math.abs(list[i]![0]! - from!)).toBeLessThan(0.2)
      expect(Math.abs(list[i]![1]! - to!)).toBeLessThan(0.2)
    }
    expect(pieces(sound(5), 10, 0.35)).toEqual([])
    expect(pieces(new Float32Array(0), 10, 0.35)).toEqual([])
  })
  it('cuts long speech at its quietest moment and loses nothing', () => {
    const list = pieces(sound(40, [0, 17], [17.2, 40]), 28, 1.2)
    expect(list.every((p) => p.end - p.start <= 28.4 * SPEECH_RATE)).toBe(true)
    expect(list[0]!.end / SPEECH_RATE).toBeCloseTo(17.1, 0)
    list.slice(1).forEach((p, i) => expect(p.start - list[i]!.end).toBeLessThanOrEqual(0))
  })
  it('hears a quiet speaker next to a loud one, but not quiet noise', () => {
    const talk = sound(30, [2, 5], [20, 23])
    // The second speaker is 40 dB quieter, with an equally quieter background.
    const both = talk.map((v, i) => (i > 12 * SPEECH_RATE ? v / 100 : v))
    const list = seconds(pieces(both, 28, 1.2))
    expect(list.some(([from, to]) => from! < 20.2 && to! > 22.8)).toBe(true)
    expect(list.some(([from, to]) => from! < 2.2 && to! > 4.8)).toBe(true)
  })
  it('hears a quiet speaker who starts one second after a loud one', () => {
    const talk = sound(14, [2, 6], [7, 12]).map((v, i) => (i > 6.5 * SPEECH_RATE ? v / 100 : v))
    const list = seconds(pieces(talk, 28, 0.7))
    expect(list.some(([from, to]) => from! <= 7.1 && to! >= 11.8)).toBe(true)
  })
  it('spreads words over the voiced time only', () => {
    const [piece] = pieces(sound(6, [1, 2], [3, 4]), 10, 1.5)
    const words = spread('aaaa bbbb cccc dddd', piece!)
    expect(words).toHaveLength(4)
    expect(words[1]!.endUs / 1e6).toBeCloseTo(2, 1)
    expect(words[2]!.startUs / 1e6).toBeCloseTo(3, 1)
    words.slice(1).forEach((w, i) => expect(w.startUs).toBeGreaterThanOrEqual(words[i]!.endUs - 20000))
  })
  it('collapses a word that the model repeats', () => {
    const list = Array.from({ length: 9 }, (_, i) => word('hm', i, i + 1))
    expect(unstick([word('a', 0, 1), ...list, word('b', 9, 10)]).map((w) => w.text)).toEqual(['a', 'hm', 'b'])
    expect(unstick(list.slice(0, 3))).toHaveLength(3)
  })
})
describe('captions', () => {
  it('breaks at sentences, pauses and the line length, without overlap', () => {
    const words = [
      word('Dream', 1, 1.3),
      word('big.', 1.3, 1.6),
      word('Start', 1.8, 2),
      word('small', 2, 2.3),
      word('today', 4, 4.4),
      word('extraordinarily', 4.4, 5),
    ]
    const list = captions(words, 14)
    expect(list.map((c) => c.text)).toEqual(['Dream big.', 'Start small', 'today', 'extraordinarily'])
    expect(list[0]).toMatchObject({ startUs: 1e6, endUs: 1.8e6 })
    expect(list[3]!.endUs).toBe(5.3e6)
    list.slice(1).forEach((c, i) => expect(c.startUs).toBeGreaterThanOrEqual(list[i]!.endUs))
    expect(captions([word('চলো।', 0, 1), word('এগিয়ে', 1, 2)], 40)).toHaveLength(2)
  })
  it('become one valid title track and one undo step', () => {
    const h = history(readProject(newProject()))
    const { title } = captionStyle(16 / 9, false)
    const list = captions([word('One.', 0.013, 0.5), word('Two.', 0.61, 1)], 40)
    const next = edit(h, (p) => void addCaptions(p, list, title))
    const project = readProject(next.project)
    const lane = compile(project).lanes.at(-1)!
    expect(lane.track.name).toBe('Subtitles')
    expect(lane.spans).toHaveLength(2)
    expect(travel(next).project.sequence).toEqual(h.project.sequence)
  })
  it('can take the style of one caption for the whole track, keeping each text', () => {
    const p = newProject()
    const first = addCaptions(
      p,
      captions([word('One.', 0, 1), word('Two.', 1, 2)], 40),
      captionStyle(1, true).title,
    )!
    setTitle(p, first, { color: '#ffcc00', y: 0.1 })
    styleTrack(p, first)
    const titles = compile(readProject(p))
      .lanes.at(-1)!
      .spans.map((s) => ('title' in s.clip ? s.clip.title : null))
    expect(titles.map((t) => t?.text)).toEqual(['One.', 'Two.'])
    expect(titles.map((t) => [t?.color, t?.y])).toEqual([
      ['#ffcc00', 0.1],
      ['#ffcc00', 0.1],
    ])
  })
  it.each([16 / 9, 1, 9 / 16])('fits a useful line at aspect %f', (aspect) => {
    expect(captionStyle(aspect, false).maxChars).toBeGreaterThan(20)
  })
})
it('names the speech program that is installed', () => {
  const bytes = readFileSync('node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.asyncify.wasm')
  const { version } = JSON.parse(readFileSync('node_modules/onnxruntime-web/package.json', 'utf8'))
  expect(createHash('sha256').update(bytes).digest('hex')).toBe(runtime.sha256)
  expect(runtime.url).toContain('onnxruntime-web@' + version + '/')
})
