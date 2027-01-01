import { afterEach, describe, expect, it, vi } from 'vitest'
import { audition, soundFile } from '../engine/audio/sfx'
import { media, releaseMedia } from '../engine/media/library'
import { readProject } from '../types/project'

afterEach(() => {
  releaseMedia()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('imported sound effects', () => {
  it('imports audio only, reuses it alongside a built-in and keeps placement separate from import', async () => {
    // Let the real WAV decoder and waveform code run without browser playback or persistent storage.
    vi.stubGlobal('VideoDecoder', class {})
    vi.stubGlobal('window', { addEventListener: vi.fn(), setTimeout: vi.fn() })
    vi.stubGlobal('document', {
      addEventListener: vi.fn(),
      createElement: () => ({
        pause() {},
        removeAttribute() {},
        load() {},
        set src(_url: string) {
          this.onloadeddata?.()
        },
        onloadeddata: null as (() => void) | null,
      }),
    })
    vi.stubGlobal('cancelAnimationFrame', vi.fn())
    const { importFiles, insertSound, state, useEditor, undo } = await import('../stores/editor')
    useEditor.setState({ busy: '' })

    const cue = new File([soundFile('pop')], 'accent.wav')
    const subtitle = new File(['1\n00:00:00,100 --> 00:00:01,000\nTest'], 'test.srt')
    await importFiles([subtitle, cue, new File(['bad'], 'bad.wav', { type: 'audio/wav' })], 'sfx')
    expect(state().notice).toContain('test.srt')
    expect(state().notice).toContain('bad.wav')
    expect(state().timeline.spans).toHaveLength(0)
    const asset = state().history.project.assets[0]
    if (asset?.kind !== 'audio') throw Error('Missing imported sound')
    expect(asset.sfx).toBeUndefined()
    expect(asset.duration).toEqual(220000)
    expect(media(asset)?.peaks?.some((peak) => peak > 0)).toBe(true)
    await importFiles([cue], 'sfx')
    expect(state().notice).toContain('already in the library')
    await insertSound('whoosh')
    await insertSound(asset)
    await insertSound(asset)
    expect(state().notice).toBe('')
    const project = readProject(JSON.parse(JSON.stringify(state().history.project)))
    expect(project.assets).toHaveLength(2)
    const tracks = project.sequence.tracks.filter((t) => t.type === 'audio')
    expect(tracks.map((t) => t.clips[0]?.startUs)).toEqual([0, 0, 0])
    expect(tracks.filter((t) => t.clips[0]?.assetId === asset.id)).toHaveLength(2)
    undo()
    undo()
    expect(state().timeline.spans).toHaveLength(1)
    expect(state().history.project.assets).toHaveLength(2)
    undo(true)
    expect(state().timeline.spans).toHaveLength(2)
  })

  it('releases an imported preview once and ignores late playback errors after stopping', async () => {
    const file = new File([soundFile('click')], 'tick.wav')
    const create = vi.spyOn(URL, 'createObjectURL')
    const revoke = vi.spyOn(URL, 'revokeObjectURL')
    vi.stubGlobal(
      'Audio',
      class {
        play() {
          return Promise.reject(Error('interrupted'))
        }
        pause() {}
        removeAttribute() {}
        load() {}
      },
    )
    const done = vi.fn()
    const stop = audition(file, done)
    stop()
    stop()
    await Promise.resolve()
    expect(create).toHaveBeenCalledWith(file)
    expect(revoke).toHaveBeenCalledExactlyOnceWith(create.mock.results[0]!.value)
    expect(done).not.toHaveBeenCalled()
  })
})
