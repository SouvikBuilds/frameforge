import { useRef, useState, useLayoutEffect, type PointerEvent } from 'react'
import {
  Scissors,
  Trash2,
  Blend,
  Copy,
  Magnet,
  ZoomIn,
  ZoomOut,
  Maximize2,
  Volume2,
  VolumeX,
  Film,
  ChevronFirst,
  ChevronLast,
  Layers3,
  Music,
  Film as ClipIcon,
  ArrowDownToLine,
  Eye,
  EyeOff,
  Headphones,
  Lock,
  LockOpen,
  Plus,
  Quote,
  AudioLines,
  Captions,
  Shapes,
  Volume1,
  Type,
  X,
} from 'lucide-react'
import { Button } from '../ui/button'
import {
  addDissolve,
  addTitle,
  change,
  cut,
  dissolveTarget,
  duplicate,
  erase,
  move,
  moveClip,
  select,
  splitTarget,
  trimEdge,
  trimFree,
  useEditor,
} from '../../stores/editor'
import {
  US,
  addTrack,
  clamp,
  duration,
  frameAt,
  frameUs,
  freeStart,
  removeTrack,
  setTrack,
  snap,
  timecode,
  type Lane,
  type Span,
} from '../../engine/timeline'
import { transitionNames } from '../../config/effects'
import { maxTracks } from '../../types/project'
import { player } from '../../engine/playback/player'
import { Waveform } from './Waveform'
import { media } from '../../engine/media/library'
import { drop } from '../media/Library'
import type { Modal } from '../editor/Toolbar'
import { useClock } from '../../hooks/useClock'

const snapKey = 'frameforge-snap'
const snapChoices = [
  [0, 'Off'],
  [4, 'Weak'],
  [8, 'Normal'],
  [16, 'Strong'],
] as const
function savedSnap() {
  try {
    const value = localStorage.getItem(snapKey)
    return snapChoices.find(([n]) => String(n) === value)?.[0] ?? 8
  } catch {
    return 8
  }
}
type Drag = { id: string; trackId: string; start: number }
type Zoom = {
  zoom: number
  setZoom: (value: number) => void
  open: (value: Modal) => void
}
export function Timeline({ zoom, setZoom, open }: Zoom) {
  const p = useEditor((s) => s.history.project),
    t = useEditor((s) => s.timeline)
  const selected = useEditor((s) => s.selected),
    active = t.spans.find((s) => s.clip.id === selected),
    index = active?.index ?? -1,
    lane = active && t.lanes[active.trackIndex],
    fixed = !lane || lane.track.locked
  const [drag, dragTo] = useState<Drag | null>(null)
  const [snapPixels, setSnap] = useState<number>(savedSnap)
  const [view, setView] = useState({ left: 0, top: 0, width: 900 })
  const [over, hover] = useState(false)
  const scroller = useRef<HTMLDivElement>(null)
  const { fps } = p.canvas
  const pps = 10 * 2 ** (zoom / 16)
  const length = Math.max(view.width, Math.ceil((t.total * pps) / US) + Math.max(80, view.width * 0.1))
  const usAt = (x: number) => clamp(Math.round((x / pps) * US), 0, t.total)
  const from = usAt(view.left - pps),
    until = usAt(view.left + view.width + pps)
  const dragged = drag && t.spans.find((s) => s.clip.id === drag.id)
  // The top layer is listed first.
  const lanes = [...t.lanes].reverse()
  function numberOf(lane: Lane) {
    const same = t.lanes.filter((l) => l.type === lane.type)
    // Audio tracks grow downwards, so the first one is last in the list.
    return lane.type === 'audio' ? same.length - same.indexOf(lane) : same.indexOf(lane) + 1
  }
  useLayoutEffect(() => {
    const el = scroller.current!
    const update = () => setView({ left: el.scrollLeft, top: el.scrollTop, width: el.clientWidth })
    const observer = new ResizeObserver(update)
    observer.observe(el)
    el.addEventListener('scroll', update)
    update()
    return () => {
      observer.disconnect()
      el.removeEventListener('scroll', update)
    }
  }, [])
  useLayoutEffect(() => {
    const el = scroller.current!
    let previous = player.snapshot().time
    const follow = () => {
      const { time, playing } = player.snapshot(),
        x = (time * pps) / US
      if ((playing || time !== previous) && (x > el.scrollLeft + el.clientWidth - 4 || x < el.scrollLeft)) {
        el.scrollLeft = Math.max(0, x - (playing ? 24 : el.clientWidth * 0.5))
      }
      previous = time
    }
    return player.subscribe(follow)
  }, [pps])
  function fit() {
    scroller.current!.scrollLeft = 0
    setZoom(t.total ? 16 * Math.log2((view.width * 0.9 * US) / t.total / 10) : 40)
  }
  const trackAt = (x: number, y: number) =>
    document
      .elementsFromPoint(x, y)
      .find((el) => el instanceof HTMLElement && el.dataset.track)
      ?.getAttribute('data-track') ?? undefined
  /** Drags a clip. The position shown is the collision-free position that a drop commits. */
  function grab(e: PointerEvent<HTMLDivElement>, id: string) {
    const span = t.spans.find((s) => s.clip.id === id)!
    if (t.lanes[span.trackIndex]!.track.locked) return
    const el = e.currentTarget,
      { clientX, clientY } = e,
      left = el.getBoundingClientRect().left,
      length = duration(span.clip),
      playhead = player.snapshot().time
    const others = t.spans.filter((s) => s.clip.id !== id).flatMap((s) => [s.start, s.end])
    let result: Drag | null = null
    el.onpointermove = (ev) => {
      if (!result && Math.hypot(ev.clientX - clientX, ev.clientY - clientY) < 5) return
      // Measured against the content, so scrolling during a drag keeps the clip under the pointer.
      const moved = ev.clientX - el.getBoundingClientRect().left - (clientX - left)
      let start = Math.max(0, span.start + Math.round((moved / pps) * US))
      const offset = ev.altKey
        ? 0
        : snap([start, start + length], [0, playhead, ...others], (snapPixels / pps) * US)
      start = offset ? start + offset : frameUs(Math.round((start * fps) / US), fps)
      const over = trackAt(ev.clientX, ev.clientY)
      const hovered = t.lanes.find((l) => l.track.id === over && l.type === t.lanes[span.trackIndex]!.type)
      const trackId = hovered && !hovered.track.locked ? hovered.track.id : (result?.trackId ?? span.trackId)
      const clips = t.lanes
        .find((l) => l.track.id === trackId)!
        .spans.flatMap((s) => (s.clip.id === id ? [] : s.clip))
      result = { id, trackId, start: freeStart(clips, length, start) }
      dragTo(result)
    }
    const finish = () => {
      el.onpointermove = null
      el.onpointerup = null
      el.onlostpointercapture = null
      dragTo(null)
    }
    el.onpointerup = () => {
      const target = result
      finish()
      if (target) moveClip(target.id, target.trackId, target.start)
    }
    // Losing the pointer without a release cancels the move.
    el.onlostpointercapture = finish
  }
  function scrub(e: PointerEvent<HTMLDivElement>) {
    if (e.button !== 0) return
    const el = e.currentTarget
    const seek = (x: number) => {
      const pos = usAt(x - el.getBoundingClientRect().left)
      const at = pos === t.total ? t.total : Math.min(t.total, frameUs(Math.round((pos * fps) / US), fps))
      player.seek(at)
    }
    const target = e.target as HTMLElement
    const clip = target.closest<HTMLElement>('[data-clip]')
    const choose = () => {
      if (clip) select(clip.dataset.clip!)
      else if (e.pointerType === 'touch' || target.closest('.lane')) select(null)
    }
    if (e.pointerType === 'touch' && !target.closest('.ruler, .clip.active')) {
      // A finger scrolls the tracks. A tap moves the playhead and selects, and a selected clip can be dragged.
      el.onpointercancel = () => {
        el.onpointerup = null
      }
      el.onpointerup = (ev) => {
        el.onpointerup = null
        if (Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) > 10) return
        seek(ev.clientX)
        choose()
      }
      return
    }
    el.setPointerCapture(e.pointerId)
    seek(e.clientX)
    choose()
    if (clip) {
      grab(e, clip.dataset.clip!)
      return
    }
    el.onpointermove = (ev) => seek(ev.clientX)
    el.onlostpointercapture = () => {
      el.onpointermove = null
    }
  }
  const tick =
    [0.1, 0.25, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 1800, 3600, 7200].find((x) => x * pps >= 85) ??
    14400
  const step = (tick * pps) / 5,
    first = Math.floor(view.left / step),
    count = Math.ceil(view.width / step) + 2
  return (
    <section
      className={'panel timeline ' + (over ? 'over' : '')}
      onDrop={(e) => {
        hover(false)
        const trackId = trackAt(e.clientX, e.clientY)
        const inner = scroller.current!.firstElementChild!.getBoundingClientRect()
        const time = ((e.clientX - inner.left) / pps) * US
        const target = t.lanes.find((l) => l.track.id === trackId)
        const edges = target?.spans.map((s) => s.end) ?? []
        const at = time + snap([time], [0, ...edges], (snapPixels / pps) * US)
        const framed = at === time ? frameUs(Math.round((time * fps) / US), fps) : at
        // Media dropped on another type of track goes to a matching track at the same time.
        drop(e, p.assets, trackId ? { trackId, at: framed } : {})
      }}
      onDragOver={(e) => {
        e.preventDefault()
        hover(true)
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) hover(false)
      }}
    >
      <header className="panel-head tools">
        <h2>
          <Layers3 />
          Timeline
        </h2>
        <div className="divider" />
        <Button variant="subtle" size="sm" title="Add title at playhead (T)" onClick={() => addTitle()}>
          <Type />
          Title
        </Button>
        <Button title="Add a quote" onClick={() => open('quotes')}>
          <Quote />
        </Button>
        <Button title="Shapes and stickers" onClick={() => open('elements')}>
          <Shapes />
        </Button>
        <Button title="Automatic subtitles" onClick={() => open('subtitles')}>
          <Captions />
        </Button>
        <Button title="Cut silent parts" onClick={() => open('silence')}>
          <AudioLines />
        </Button>
        <Button title="Lower music under speech" onClick={() => open('duck')}>
          <Volume1 />
        </Button>
        <CutButton />
        <Button title="Duplicate clip" disabled={fixed} onClick={duplicate}>
          <Copy />
        </Button>
        <Button title="Delete clip (Backspace)" disabled={fixed} onClick={() => erase()}>
          <Trash2 />
        </Button>
        <Button title="Add cross-dissolve" disabled={!dissolveTarget()} onClick={addDissolve}>
          <Blend />
        </Button>
        <div className="divider" />
        <Button title="Move clip earlier" disabled={fixed || index < 1} onClick={() => move(index - 1)}>
          <ChevronFirst />
        </Button>
        <Button
          title="Move clip later"
          disabled={fixed || index >= lane.spans.length - 1}
          onClick={() => move(index + 1)}
        >
          <ChevronLast />
        </Button>
        <div className="flex-1" />
        <label className="snap row" title="Snapping distance. Hold Alt while dragging to ignore it.">
          <Magnet />
          <select
            aria-label="Snapping"
            value={snapPixels}
            onChange={(e) => {
              setSnap(+e.target.value)
              try {
                localStorage.setItem(snapKey, e.target.value)
              } catch {
                // The choice still applies to this session.
              }
            }}
          >
            {snapChoices.map(([n, name]) => (
              <option key={n} value={n}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <Button title="Zoom out (−)" disabled={zoom <= -80} onClick={() => setZoom(zoom - 8)}>
          <ZoomOut />
        </Button>
        <input
          className="zoom"
          type="range"
          min={-80}
          max={104}
          value={zoom}
          onChange={(e) => setZoom(+e.target.value)}
          aria-label="Timeline zoom"
        />
        <Button title="Zoom in (+)" disabled={zoom >= 104} onClick={() => setZoom(zoom + 8)}>
          <ZoomIn />
        </Button>
        <Button title="Fit sequence" onClick={fit}>
          <Maximize2 />
        </Button>
      </header>
      <div className={'sequence ' + (lanes.length > 1 ? 'stacked' : '')}>
        <div className="track-head" onWheel={(e) => (scroller.current!.scrollTop += e.deltaY)}>
          <div className="ruler-label">
            <Clock fps={fps} />
            <Button
              title="Add video track"
              disabled={t.videos.length >= maxTracks}
              onClick={() => change((d) => addTrack(d))}
            >
              <Plus />
            </Button>
            <Button
              title="Add title track"
              disabled={t.lanes.filter((l) => l.type === 'title').length >= maxTracks}
              onClick={() => change((d) => addTrack(d, 'title'))}
            >
              <Type />
            </Button>
            <Button
              title="Add audio track"
              disabled={t.lanes.filter((l) => l.type === 'audio').length >= maxTracks}
              onClick={() => change((d) => addTrack(d, 'audio'))}
            >
              <Music />
            </Button>
          </div>
          <div className="track-titles">
            <div style={{ transform: 'translateY(' + -view.top + 'px)' }}>
              {lanes.map((l) => (
                <TrackHead
                  key={l.track.id}
                  lane={l}
                  number={numberOf(l)}
                  only={l.type === 'video' && t.videos.length < 2}
                />
              ))}
            </div>
          </div>
        </div>
        <div className="tracks" ref={scroller}>
          <div className="track-inner" style={{ width: length }} onPointerDown={scrub}>
            <div className="ruler">
              {Array.from({ length: count }, (_, i) => {
                const n = first + i,
                  s = (n * tick) / 5,
                  minutes = Math.floor(s / 60)
                const label =
                  tick >= 1
                    ? String(minutes).padStart(2, '0') + ':' + String(Math.round(s % 60)).padStart(2, '0')
                    : timecode(Math.round(s * US), fps).slice(3)
                return (
                  <i key={n} style={{ left: n * step }} className={n % 5 === 0 ? 'major' : ''}>
                    {n % 5 === 0 && <span>{label}</span>}
                  </i>
                )
              })}
            </div>
            {lanes.map((l) => {
              const all: Span[] = l.spans
              const spans = all
                .slice(l.locate(from), l.locate(until) + 1)
                .filter((s) => s.clip.id !== drag?.id)
              if (dragged && drag.trackId === l.track.id)
                spans.push({
                  ...dragged,
                  ...(dragged.kind === 'media' ? { lead: 0 } : {}),
                  start: drag.start,
                  end: drag.start + dragged.end - dragged.start,
                } as Span)
              return (
                <div
                  key={l.track.id}
                  data-track={l.track.id}
                  className={
                    'lane ' +
                    ('visible' in l.track && !l.track.visible ? 'hidden-track ' : '') +
                    (l.track.locked ? 'locked' : '')
                  }
                >
                  {l === t.videos[0] && !t.videos.some((v) => v.spans.length) && (
                    <div className="empty-lane">
                      <ArrowDownToLine />
                      Drop a video here to start editing
                    </div>
                  )}
                  {spans.map((span) => (
                    <ClipBlock
                      key={span.clip.id}
                      span={span}
                      before={all[span.index - 1]?.end ?? 0}
                      after={all[span.index + 1]?.start ?? Infinity}
                      pps={pps}
                      active={span.clip.id === selected}
                      locked={l.track.locked}
                      fps={fps}
                    />
                  ))}
                  {spans.map(
                    (span) =>
                      span.kind === 'media' &&
                      span.lead > 0 && (
                        <div
                          key={span.clip.id}
                          className="dissolve"
                          title={transitionNames[span.clip.dissolve?.kind ?? 'dissolve']}
                          style={{
                            left: (span.from * pps) / US,
                            width: Math.max(4, (2 * span.lead * pps) / US),
                          }}
                        />
                      ),
                  )}
                </div>
              )
            })}
            <Playhead pps={pps} />
          </div>
        </div>
      </div>
      <div className="timeline-status">
        <span>
          <Film />
          {t.spans.length} {t.spans.length === 1 ? 'clip' : 'clips'}
        </span>
        <span>{timecode(t.total, fps)}</span>
        <div className="grow" />
        <span className="keys">
          <kbd>Space</kbd> Play / Pause
        </span>
        <span className="keys">
          <kbd>S</kbd> Split
        </span>
        <span className="keys">
          <kbd>←</kbd>
          <kbd>→</kbd> Step frame
        </span>
      </div>
    </section>
  )
}
function TrackHead({ lane, number, only }: { lane: Lane; number: number; only: boolean }) {
  const { track } = lane
  const set = (patch: Parameters<typeof setTrack>[2]) => change((p) => setTrack(p, track.id, patch))
  return (
    <div className="track-title" data-type={lane.type}>
      <div className="row">
        <span className="badge">
          {lane.type === 'video' ? 'V' : lane.type === 'audio' ? 'A' : 'T'}
          {number}
        </span>
        <span className="grow truncate">{track.name}</span>
        {!only && (
          <Button
            title={'Remove ' + track.name}
            disabled={track.locked}
            onClick={() => change((p) => removeTrack(p, track.id))}
          >
            <X />
          </Button>
        )}
      </div>
      <div className="row track-tools">
        {'visible' in track && (
          <Button
            aria-pressed={!track.visible}
            title={(track.visible ? 'Hide ' : 'Show ') + track.name}
            onClick={() => set({ visible: !track.visible })}
          >
            {track.visible ? <Eye /> : <EyeOff />}
          </Button>
        )}
        {track.type !== 'title' && (
          <>
            <Button
              aria-pressed={track.muted}
              title={(track.muted ? 'Unmute ' : 'Mute ') + track.name}
              onClick={() => set({ muted: !track.muted })}
            >
              {track.muted ? <VolumeX /> : <Volume2 />}
            </Button>
            <Button
              aria-pressed={track.solo}
              title={(track.solo ? 'Unsolo ' : 'Solo ') + track.name}
              onClick={() => set({ solo: !track.solo })}
            >
              <Headphones />
            </Button>
          </>
        )}
        <Button
          aria-pressed={track.locked}
          title={(track.locked ? 'Unlock ' : 'Lock ') + track.name}
          onClick={() => set({ locked: !track.locked })}
        >
          {track.locked ? <Lock /> : <LockOpen />}
        </Button>
      </div>
    </div>
  )
}
function CutButton() {
  const { time } = useClock()
  // Subscribe to the inputs of splitTarget.
  useEditor((s) => s.selected)
  useEditor((s) => s.timeline)
  return (
    <Button title="Split at playhead (S)" disabled={!splitTarget(time)} onClick={cut}>
      <Scissors />
    </Button>
  )
}
function Clock({ fps }: { fps: number }) {
  return <span>{timecode(useClock().time, fps)}</span>
}
function Playhead({ pps }: { pps: number }) {
  return (
    <div className="playhead" style={{ transform: 'translateX(' + (useClock().time * pps) / US + 'px)' }}>
      <i />
    </div>
  )
}
type BlockProps = {
  span: Span
  before: number
  after: number
  pps: number
  active: boolean
  locked: boolean
  fps: number
}
type Edge = 'start' | 'end'
function ClipBlock({ span, before, after, pps, active, locked, fps }: BlockProps) {
  const { clip, start, end } = span,
    title = span.kind === 'title',
    // Titles and audio keep their place when an edge moves. Video clips ripple.
    free = span.kind !== 'media',
    entry = title ? undefined : media(span.asset),
    graphic = title ? span.clip.title.graphic : null,
    name = !title
      ? span.asset.name
      : graphic
        ? graphic.kind === 'image'
          ? 'Picture'
          : graphic.kind[0]!.toUpperCase() + graphic.kind.slice(1)
        : span.clip.title.text.trim().replace(/\s+/g, ' ') || 'Empty title'
  const [drag, dragTo] = useState<{ edge: Edge; delta: number } | null>(null)
  function handle(e: PointerEvent<HTMLDivElement>, edge: Edge) {
    e.stopPropagation()
    select(clip.id)
    player.pause()
    const el = e.currentTarget,
      x = e.clientX
    el.setPointerCapture(e.pointerId)
    let delta = 0
    const room = end - start - Math.min(frameUs(1, fps), end - start)
    // Free clips stop at their neighbours. Media also stops at the ends of its source.
    const head = title ? Infinity : span.clip.inUs / span.clip.speed,
      tail = title ? Infinity : (span.asset.duration - span.clip.outUs) / span.clip.speed
    const [min, max] =
      edge === 'start'
        ? [Math.max(-head, free ? before - start : -Infinity), room]
        : [-room, Math.min(tail, free ? after - end : Infinity)]
    el.onpointermove = (ev) => {
      delta = clamp(frameUs(Math.round(((ev.clientX - x) / pps) * fps), fps), min, max)
      dragTo({ edge, delta })
    }
    el.onpointerup = () => {
      if (delta && free) trimFree(edge, (edge === 'start' ? start : end) + delta)
      else if (delta && span.kind === 'media') {
        const side = edge === 'start' ? 'inUs' : 'outUs'
        trimEdge(side, span.clip[side] + delta * span.clip.speed)
      }
      dragTo(null)
    }
    el.onlostpointercapture = () => {
      el.onpointermove = null
      el.onpointerup = null
      dragTo(null)
    }
  }
  const from = start + (drag?.edge === 'start' ? drag.delta : 0),
    to = end + (drag?.edge === 'end' ? drag.delta : 0)
  return (
    <div
      className={
        'clip ' +
        (active ? 'active ' : '') +
        (title ? 'title-clip ' : span.kind === 'audio' ? 'audio-clip ' : '') +
        (!title && !entry ? 'missing' : '')
      }
      data-clip={clip.id}
      role="button"
      tabIndex={0}
      aria-label={'Select ' + name}
      aria-pressed={active}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          select(clip.id)
          player.seek(start)
        }
      }}
      style={{ left: (from * pps) / US, width: Math.max(2, ((to - from) * pps) / US) }}
    >
      <div className="clip-label">
        {graphic ? <Shapes /> : title ? <Type /> : span.kind === 'audio' ? <Music /> : <ClipIcon />}
        <span className="truncate">{name}</span>
        {!title && span.clip.speed !== 1 && <span>{+span.clip.speed.toFixed(2)}×</span>}
        {drag && <span>{frameAt(to - from, fps)}f</span>}
      </div>
      {span.kind === 'audio' && entry?.peaks && (
        <Waveform peaks={entry.peaks} span={span} width={((end - start) * pps) / US} />
      )}
      {span.kind === 'media' && (
        <div
          className="strip"
          style={entry?.poster ? { backgroundImage: 'url(' + entry.poster + ')' } : {}}
        />
      )}
      {'motion' in clip &&
        clip.motion &&
        'keys' in clip.motion &&
        clip.motion.keys
          .filter((k) => start + k.at >= from && start + k.at < to)
          .map((k) => (
            <button
              key={k.at}
              type="button"
              className="key"
              title={'Go to keyframe at ' + timecode(start + k.at, fps)}
              style={{ left: ((start + k.at - from) * pps) / US }}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation()
                select(clip.id)
                player.seek(start + k.at)
              }}
            />
          ))}
      {!locked && (
        <>
          <div className="edge left" title="Trim start" onPointerDown={(e) => handle(e, 'start')} />
          <div className="edge right" title="Trim end" onPointerDown={(e) => handle(e, 'end')} />
        </>
      )}
    </div>
  )
}
