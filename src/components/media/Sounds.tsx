import { useEffect, useRef, useState } from 'react'
import { Link2, Play, Plus, Search, Square, Upload } from 'lucide-react'
import { soundIds, sounds, type SoundId } from '../../config/sounds'
import { audition } from '../../engine/audio/sfx'
import { audioFormats, media } from '../../engine/media/library'
import { player } from '../../engine/playback/player'
import { US } from '../../engine/timeline'
import { importFiles, insertSound, notify } from '../../stores/editor'
import type { Asset, AudioAsset } from '../../types/project'
import { Button } from '../ui/button'

const builtIn = soundIds.map((id) => ({ id, sound: id, ...sounds[id] }))
type Props = { assets: Asset[]; relink: (asset: AudioAsset) => void }

export function Sounds({ assets, relink }: Props) {
  const [tab, setTab] = useState<'Built-in' | 'Imported'>('Built-in')
  const [query, setQuery] = useState('')
  const [playing, setPlaying] = useState<string | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const stop = useRef<(() => void) | null>(null)
  useEffect(() => () => stop.current?.(), [])
  function clear() {
    stop.current?.()
    stop.current = null
    setPlaying(null)
  }
  function preview(id: string, source: SoundId | File) {
    clear()
    if (id === playing) return
    player.pause()
    setPlaying(id)
    // A seek, edit or playback command returns control to the timeline.
    const unsubscribe = player.subscribe(clear)
    const cancel = audition(source, (failed) => {
      clear()
      if (failed) notify('This browser could not play the sound.')
    })
    stop.current = () => {
      unsubscribe()
      cancel()
    }
  }
  function show(next: typeof tab) {
    clear()
    setQuery('')
    setTab(next)
  }
  function chooseFiles() {
    clear()
    input.current?.click()
  }
  function addFiles(files: FileList) {
    if (!files.length) return
    show('Imported')
    void importFiles([...files], 'sfx')
  }
  if (!('VideoDecoder' in window) || !('AudioDecoder' in window))
    return <p className="shelf hint">Sound effects need WebCodecs. Open FrameForge in desktop Chrome.</p>

  const imported = assets
    .filter((a): a is AudioAsset => a.kind === 'audio' && !a.sfx)
    .reverse()
    .map((sound) => ({ id: sound.id, name: sound.name, seconds: sound.duration / US, sound }))
  const filter = query.trim().toLowerCase()
  const items = tab === 'Built-in' ? builtIn : imported.filter((a) => a.name.toLowerCase().includes(filter))
  return (
    <div
      className="sound-panel"
      onDrop={(e) => {
        e.preventDefault()
        addFiles(e.dataTransfer.files)
      }}
    >
      <header className="panel-head">
        <h2>Sound effects</h2>
        <input
          hidden
          ref={input}
          type="file"
          multiple
          accept={audioFormats}
          aria-label="Import sound effect files"
          onChange={(e) => {
            if (e.target.files) addFiles(e.target.files)
            e.target.value = ''
          }}
        />
        <Button variant="subtle" size="sm" onClick={chooseFiles}>
          <Upload /> Import SFX
        </Button>
      </header>
      <div className="shelf-tabs">
        {(['Built-in', 'Imported'] as const).map((name) => (
          <button key={name} aria-pressed={tab === name} onClick={() => show(name)}>
            {name}
            <span className="count" aria-hidden>
              {name === 'Built-in' ? builtIn.length : imported.length}
            </span>
          </button>
        ))}
      </div>
      {tab === 'Imported' && imported.length > 0 && (
        <div className="bin-tools flex">
          <label className="search flex items-center gap-2">
            <Search />
            <input
              type="search"
              aria-label="Search imported sounds"
              placeholder="Search imported sounds"
              value={query}
              onChange={(e) => {
                clear()
                setQuery(e.target.value)
              }}
            />
          </label>
        </div>
      )}
      <div className="shelf scroll" key={tab === 'Imported' ? imported.length : tab}>
        {tab === 'Imported' && !imported.length ? (
          <button className="drop-zone" onClick={chooseFiles}>
            <Upload />
            <strong>Drop audio here</strong>
            <span>or browse files</span>
            <small>MP3 · WAV · M4A · AAC · OGG · FLAC</small>
          </button>
        ) : (
          <p className="hint">
            {items.length ? 'Preview a sound or use + to add it at the playhead.' : 'No matching sounds'}
          </p>
        )}
        {items.map(({ id, name, seconds, sound }) => {
          const source = typeof sound === 'string' ? sound : media(sound)?.file
          const active = playing === id
          return (
            <div className="row sound-item" key={id}>
              <Button
                title={(active ? 'Stop ' : 'Preview ') + name}
                aria-pressed={active}
                disabled={!source}
                onClick={() => source && preview(id, source)}
              >
                {active ? <Square /> : <Play />}
              </Button>
              <span className="truncate" title={name}>
                {name}
                <small>{source ? seconds.toFixed(2) + ' s' : 'Missing file'}</small>
              </span>
              {typeof sound !== 'string' && !source ? (
                <Button title={'Relink ' + name} onClick={() => relink(sound)}>
                  <Link2 />
                </Button>
              ) : (
                <Button title={'Add ' + name + ' at playhead'} onClick={() => void insertSound(sound)}>
                  <Plus />
                </Button>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
