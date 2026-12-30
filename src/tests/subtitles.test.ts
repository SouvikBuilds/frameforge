import { describe, expect, it, vi } from 'vitest'
import { frameReader } from '../engine/export/frames'
import { edit, history, travel } from '../engine/history'
import { isSubtitle, parseSubtitles, readSubtitles } from '../engine/media/subtitles'
import { captionStyle } from '../engine/speech/captions'
import { addCaptions, addTrack, compile, frameUs } from '../engine/timeline'
import { maxTracks, newProject, readProject } from '../types/project'

const srt =
  '\uFEFF1\r\n00:00:00,500 --> 00:00:01,750\r\n<i>First</i> &amp; last\r\nবাংলা\r\n' +
  '  \r\n2\r\n00:00:02,125 --> 00:00:03,000\r\nSecond'

describe('subtitle files', () => {
  it('reads numbered SRT with a BOM, Windows line breaks, non-Latin text and no final blank line', async () => {
    const file = new File([srt], 'example.SRT')
    expect(isSubtitle(file)).toBe(true)
    expect(isSubtitle(new File([srt], 'example.srt.mp4'))).toBe(false)
    expect(await readSubtitles(file)).toEqual([
      { startUs: 500000, endUs: 1750000, text: 'First & last\nবাংলা' },
      { startUs: 2125000, endUs: 3000000, text: 'Second' },
    ])
  })

  it('reads UTF-16 with a byte order mark and rejects unreadable text', async () => {
    const encoded = Uint8Array.from(Buffer.from(srt, 'utf16le'))
    expect(await readSubtitles(new File([encoded], 'test.srt'))).toEqual(parseSubtitles(srt))
    await expect(readSubtitles(new File([new Uint8Array([0xff])], 'bad.srt'))).rejects.toThrow('UTF-8')
  })

  it('keeps WebVTT text and timing, ignoring metadata, notes, settings and styling', () => {
    const vtt = [
      'WEBVTT - English\nKind: captions',
      'NOTE Ignore this\ncomment',
      'STYLE\n::cue { color: lime }',
      'region-1\n01:02:03.004 --> 01:02:04.250 align:start\n<v Ali><c.red>Hello</c> <01:02:03.500>there',
      '00:00.100 --> 00:01.000\nA &lt; B<br>Next line',
    ]
    expect(parseSubtitles(vtt.join('\n\n'))).toEqual([
      { startUs: 100000, endUs: 1000000, text: 'A < B\nNext line' },
      { startUs: 3723004000, endUs: 3724250000, text: 'Hello there' },
    ])
  })

  it.each([
    ['', 'empty'],
    ['WEBVTT\n\nNOTE No speech', 'No subtitles'],
    ['not a subtitle file', 'time range'],
    ['00:00:60,000 --> 00:01:05,000\ntext', 'valid times'],
    ['00:00:02,500 --> 00:00:02,500\ntext', 'valid times'],
    ['23:59:59,000 --> 24:00:00,001\ntext', '24 hours'],
    ['00:00:00,000 --> 00:00:01,000', 'characters'],
    [srt + '\n3\n00:00:03,100 --> 00:00:04,000\nanother', 'blank line'],
    [srt + '\n\n3\n00:00:04,000 --> 00:00:03,000\nbad', 'Subtitle 3'],
  ])('rejects invalid input (%#) before insertion', (source, message) => {
    expect(() => parseSubtitles(source)).toThrow(message)
  })
})

describe('subtitle timeline', () => {
  const { title } = captionStyle(16 / 9, true)
  it('keeps simultaneous and sub-frame cues, including after JSON, undo and redo', () => {
    const before = history(newProject())
    const cues = parseSubtitles(srt + '\n\n00:00:01,100 --> 00:00:01,101\nOther speaker')
    const next = edit(before, (p) => void addCaptions(p, cues, title, 'sample.srt'))
    const project = readProject(JSON.parse(JSON.stringify(next.project)))
    const timeline = compile(project)
    expect(timeline.spans).toHaveLength(3)
    expect(timeline.lanes.map((l) => l.track.name)).toEqual(['Video 1', 'sample.srt', 'sample.srt 2'])
    const layers = timeline.layers(1100000).filter((l) => l.kind === 'title')
    expect(layers.map((l) => l.clip.title.text)).toEqual(['First & last\nবাংলা', 'Other speaker'])
    expect(layers[1]!.clip.title.y).toBeLessThan(layers[0]!.clip.title.y)
    expect(timeline.layers(frameUs(34, 30))).toHaveLength(1)
    expect(travel(next).project.sequence).toEqual(before.project.sequence)
    expect(travel(travel(next), true).project.sequence).toEqual(project.sequence)
  })

  it('uses the same first and last frames in preview and offline export, with a gap', async () => {
    const p = newProject()
    p.canvas.fps = 24
    addCaptions(p, parseSubtitles(srt), title)
    const timeline = compile(readProject(p))
    const reader = frameReader(
      timeline,
      () => {
        throw Error('No media required')
      },
      24,
    )
    for (let i = 0; i <= 72; i++) {
      const expected = i >= 12 && i < 42 ? ['First & last\nবাংলা'] : i >= 51 && i < 72 ? ['Second'] : []
      const preview = timeline
        .layers(frameUs(i, 24))
        .flatMap((l) => (l.kind === 'title' ? [l.clip.title.text] : []))
      const exported = (await reader.layers(i)).flatMap((l) => ('title' in l ? [l.title.text] : []))
      expect(preview).toEqual(expected)
      expect(exported).toEqual(expected)
    }
    await reader.close()
  })

  it('leaves existing tracks intact if the file needs more than the free tracks', () => {
    const p = newProject()
    for (let i = 0; i < maxTracks - 1; i++) addTrack(p, 'title')
    const cues = parseSubtitles(srt + '\n\n00:00:01,000 --> 00:00:02,000\nOverlap')
    expect(() => addCaptions(p, cues, title)).toThrow('title tracks')
    expect(p.sequence.tracks).toHaveLength(maxTracks)
  })

  it('routes a dropped SRT directly to editable titles and reports a broken file without partial edits', async () => {
    vi.stubGlobal('window', { addEventListener: vi.fn(), setTimeout: vi.fn() })
    vi.stubGlobal('document', { addEventListener: vi.fn() })
    vi.stubGlobal('cancelAnimationFrame', vi.fn())
    try {
      const { importFiles, state, useEditor, selectedSpan, undo } = await import('../stores/editor')
      useEditor.setState({ busy: '' })
      await importFiles([new File([srt], 'captions.srt')], { at: 4_000_000 })
      expect(state().notice).toBe('')
      expect(state().history.project.assets).toEqual([])
      expect(selectedSpan()).toMatchObject({
        kind: 'title',
        start: 500000,
        clip: { title: { text: 'First & last\nবাংলা', font: 'hind' } },
      })
      const saved = state().history
      await importFiles([new File([srt + '\n\n3\nbad time\nbad'], 'broken.srt')])
      expect(state().notice).toContain('broken.srt · Subtitle 3')
      expect(state().history).toBe(saved)
      undo()
      expect(state().timeline.spans).toHaveLength(0)
    } finally {
      vi.unstubAllGlobals()
    }
  })
})
