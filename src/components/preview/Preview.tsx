import { useLayoutEffect, useRef, useState } from 'react'
import {
  Monitor,
  Maximize,
  Minimize,
  Volume2,
  VolumeX,
  Repeat2,
  SkipBack,
  SkipForward,
  Pause,
  Play,
  Scan,
} from 'lucide-react'
import { player } from '../../engine/playback/player'
import { muteAll, notify, useEditor } from '../../stores/editor'
import { useClock } from '../../hooks/useClock'
import { timecode } from '../../engine/timeline'
import { Button } from '../ui/button'
import { Mark } from '../ui/mark'
export function Preview() {
  const p = useEditor((s) => s.history.project),
    total = useEditor((s) => s.timeline.total)
  const canvas = useRef<HTMLCanvasElement>(null),
    panel = useRef<HTMLElement>(null)
  const [safe, setSafe] = useState(false),
    [full, setFull] = useState(false)
  useLayoutEffect(() => {
    const clear = player.attach(canvas.current!)
    const onChange = () => setFull(!!document.fullscreenElement)
    document.addEventListener('fullscreenchange', onChange)
    return () => {
      clear()
      document.removeEventListener('fullscreenchange', onChange)
    }
  }, [])
  const { width, height, fps } = p.canvas
  const muted = p.sequence.tracks.every((t) => t.type !== 'video' || t.muted)
  function fullscreen() {
    void (document.fullscreenElement ? document.exitFullscreen() : panel.current!.requestFullscreen()).catch(
      () => notify('Fullscreen is unavailable here.'),
    )
  }
  return (
    <section className="panel preview" ref={panel}>
      <header className="panel-head">
        <h2>
          <Monitor />
          Preview
        </h2>
        <div className="row">
          <span className="details">
            {width} × {height} &nbsp;·&nbsp; {fps} fps
          </span>
          <Button aria-pressed={safe} title="Safe areas" onClick={() => setSafe(!safe)}>
            <Scan />
          </Button>
        </div>
      </header>
      <div className="stage" onDoubleClick={fullscreen}>
        <div
          className="picture"
          style={{ aspectRatio: width + '/' + height, width: 'min(100%, ' + (100 * width) / height + 'cqh)' }}
        >
          <canvas ref={canvas} width={width} height={height} aria-label="Sequence preview" />
          {!total && (
            <div className="empty-screen">
              <Mark />
              <span>No clips on timeline</span>
            </div>
          )}
          {safe && (
            <div className="safe">
              <i />
            </div>
          )}
        </div>
      </div>
      <Transport total={total} fps={fps} full={full} fullscreen={fullscreen} muted={muted} />
    </section>
  )
}
function Transport({
  total,
  fps,
  full,
  fullscreen,
  muted,
}: {
  total: number
  fps: number
  full: boolean
  fullscreen: () => void
  muted: boolean
}) {
  const { time, playing, speed, loop } = useClock()
  return (
    <div className="transport">
      <div className="time" data-testid="time">
        <b>{timecode(time, fps)}</b>
        <span> / {timecode(total, fps)}</span>
      </div>
      <div className="row transport-center">
        <Button title="Previous frame (←)" disabled={!total} onClick={() => player.step(-1)}>
          <SkipBack />
        </Button>
        <Button
          title={playing ? 'Pause (Space)' : 'Play (Space)'}
          disabled={!total}
          className="play"
          onClick={player.toggle}
        >
          {playing ? <Pause /> : <Play />}
        </Button>
        <Button title="Next frame (→)" disabled={!total} onClick={() => player.step(1)}>
          <SkipForward />
        </Button>
      </div>
      <div className="row justify-end">
        <select aria-label="Preview speed" value={speed} onChange={(e) => player.speed(+e.target.value)}>
          {[0.25, 0.5, 1, 1.5, 2].map((n) => (
            <option key={n} value={n}>
              {n}×
            </option>
          ))}
        </select>
        <Button title="Loop preview" aria-pressed={loop} onClick={player.loop}>
          <Repeat2 />
        </Button>
        <Button
          title={muted ? 'Unmute all tracks' : 'Mute all tracks'}
          aria-pressed={muted}
          onClick={() => muteAll(!muted)}
        >
          {muted ? <VolumeX /> : <Volume2 />}
        </Button>
        <Button title="Fullscreen preview" onClick={fullscreen}>
          {full ? <Minimize /> : <Maximize />}
        </Button>
      </div>
    </div>
  )
}
