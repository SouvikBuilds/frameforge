import { useLayoutEffect, useRef, useState } from 'react'
import {
  Monitor,
  Scaling,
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
  ChartNoAxesColumn,
} from 'lucide-react'
import { player } from '../../engine/playback/player'
import { muteAll, notify, stopPicking, useEditor } from '../../stores/editor'
import { useClock } from '../../hooks/useClock'
import { timecode } from '../../engine/timeline'
import { Button } from '../ui/button'
import { Mark } from '../ui/mark'
import { Scopes } from './Scopes'
import { ScaleBar, TransformHandles } from './Transform'
export function Preview() {
  const p = useEditor((s) => s.history.project),
    total = useEditor((s) => s.timeline.total)
  const canvas = useRef<HTMLCanvasElement>(null),
    panel = useRef<HTMLElement>(null)
  const [safe, setSafe] = useState(false),
    [full, setFull] = useState(false),
    [scopes, setScopes] = useState(false)
  const stage = useRef<HTMLDivElement>(null)
  const [zoom, setZoom] = useState(0)
  useLayoutEffect(() => setZoom(0), [p.id])
  const [resizing, resize] = useState(false)
  const selected = useEditor((s) => s.timeline.spans.find((span) => span.clip.id === s.selected))
  const track = selected && p.sequence.tracks[selected.trackIndex]
  const layer =
    selected && selected.kind !== 'audio' && track?.type !== 'audio' && track?.visible && !track.locked
      ? selected
      : undefined
  const pick = useEditor((s) => s.pick)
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
  useLayoutEffect(() => {
    const el = stage.current!
    el.scrollLeft = (el.scrollWidth - el.clientWidth) / 2
    el.scrollTop = (el.scrollHeight - el.clientHeight) / 2
  }, [zoom, width, height, full])
  useLayoutEffect(() => {
    if (!layer || pick) resize(false)
  }, [layer, pick])
  function toggleResize() {
    if (!layer) return
    if (!resizing) {
      player.pause()
      const { time } = player.snapshot()
      const lead = layer.kind === 'media' ? layer.lead : 0
      const tail = layer.kind === 'media' ? layer.tail : 0
      if (time < layer.start + lead || time >= layer.end - tail)
        player.seek(Math.floor((layer.start + lead + layer.end - tail) / 2))
    }
    resize(!resizing)
  }
  const muted = p.sequence.tracks.every((t) => t.type === 'title' || t.muted)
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
          <select
            aria-label="Monitor zoom"
            title="Preview only · Scroll to pan"
            value={zoom}
            onChange={(e) => setZoom(+e.target.value)}
          >
            <option value={0}>Fit</option>
            {[25, 50, 75, 100, 150, 200, 400].map((n) => (
              <option value={n} key={n}>
                {n}%
              </option>
            ))}
          </select>
          <Button
            className="resize-layer"
            title="Resize and move selected layer"
            disabled={!layer || !!pick}
            aria-pressed={resizing}
            onClick={toggleResize}
          >
            <Scaling />
            <span>Resize</span>
          </Button>
          <Button aria-pressed={scopes} title="Color scopes" onClick={() => setScopes(!scopes)}>
            <ChartNoAxesColumn />
          </Button>
          <Button aria-pressed={safe} title="Safe areas" onClick={() => setSafe(!safe)}>
            <Scan />
          </Button>
        </div>
      </header>
      <div ref={stage} className="stage" onDoubleClick={fullscreen}>
        <div
          className="picture"
          style={{
            aspectRatio: width + '/' + height,
            width: zoom ? (width * zoom) / 100 : 'min(100%, ' + (100 * width) / height + 'cqh)',
          }}
        >
          <canvas ref={canvas} aria-label="Sequence preview" />
          {!total && (
            <div className="empty-screen">
              <Mark />
              <span>No clips on timeline</span>
            </div>
          )}
          {pick && (
            <button
              className="pick"
              aria-label="Click the object to follow"
              onKeyDown={(e) => {
                if (e.key === 'Escape') stopPicking()
              }}
              onClick={(e) => {
                const box = e.currentTarget.getBoundingClientRect()
                pick((e.clientX - box.left) / box.width, (e.clientY - box.top) / box.height)
              }}
            >
              <span>Click the object to follow</span>
            </button>
          )}
          {resizing && layer && !pick && <TransformHandles key={layer.clip.id} span={layer} />}
          {safe && (
            <div className="safe">
              <i />
            </div>
          )}
        </div>
      </div>
      {scopes && <Scopes picture={canvas} />}
      {resizing && layer && !pick && <ScaleBar span={layer} close={() => resize(false)} />}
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
