import { useEffect, useRef, useState } from 'react'
import { Play, Plus, Square } from 'lucide-react'
import { soundIds, sounds, type SoundId } from '../../config/sounds'
import { audition } from '../../engine/audio/sfx'
import { player } from '../../engine/playback/player'
import { insertSound, notify } from '../../stores/editor'
import { Button } from '../ui/button'

export function Sounds() {
  const [playing, setPlaying] = useState<SoundId | null>(null)
  const stop = useRef<(() => void) | null>(null)
  useEffect(() => () => stop.current?.(), [])
  function clear() {
    stop.current?.()
    stop.current = null
    setPlaying(null)
  }
  function preview(id: SoundId) {
    clear()
    if (id === playing) return
    player.pause()
    setPlaying(id)
    stop.current = audition(id, (failed) => {
      stop.current = null
      setPlaying(null)
      if (failed) notify('This browser could not play the sound.')
    })
  }
  if (!('VideoDecoder' in window) || !('AudioDecoder' in window))
    return <p className="shelf hint">Sound effects need WebCodecs. Open FrameForge in desktop Chrome.</p>
  return (
    <div className="shelf scroll">
      <h3>Sound effects</h3>
      <p className="hint">Preview a sound or add it at the playhead. These sounds work offline.</p>
      {soundIds.map((id) => {
        const { name, seconds } = sounds[id]
        return (
          <div className="row sound-item" key={id}>
            <Button
              title={(playing === id ? 'Stop ' : 'Preview ') + name}
              aria-pressed={playing === id}
              onClick={() => preview(id)}
            >
              {playing === id ? <Square /> : <Play />}
            </Button>
            <span>
              {name}
              <small>{seconds.toFixed(2)} s</small>
            </span>
            <Button
              title={'Add ' + name + ' at playhead'}
              onClick={() => {
                clear()
                void insertSound(id)
              }}
            >
              <Plus />
            </Button>
          </div>
        )
      })}
    </div>
  )
}
