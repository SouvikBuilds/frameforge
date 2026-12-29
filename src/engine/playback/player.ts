import { compose, type Drawable } from '../renderer/compose'
import {
  clamp,
  compile,
  frameAt,
  frameUs,
  sampleTime,
  US,
  type SourceLayer,
  type SourceSpan,
} from '../timeline'
import { fadeGain } from '../audio/fade'
import { media } from '../media/library'
import { newProject, type Project } from '../../types/project'

type Clock = { time: number; playing: boolean; loop: boolean; speed: number }
/** One media element per video or audio track, so sources on different tracks can play together. */
type Slot = {
  video: HTMLVideoElement
  url: string
  storageId: string
  span: SourceSpan | null
  cued: string
  output?: { source: MediaElementAudioSourceNode; gain: GainNode }
}
const cueAhead = 1.5 * US
const position = (at: SourceLayer) => sampleTime(at.sourceUs, at.clip.outUs, Math.max(0, at.asset.firstUs))
const timeOf = (span: SourceSpan, v: HTMLVideoElement) =>
  span.start + Math.round(v.currentTime * US) - Math.max(0, span.asset.firstUs) - span.clip.inUs

export class Player {
  private clock: Clock = { time: 0, playing: false, loop: false, speed: 1 }
  private listeners = new Set<() => void>()
  private ctx: CanvasRenderingContext2D | null = null
  private slots = new Map<string, Slot>()
  private project = newProject()
  private timeline = compile(this.project)
  private generation = 0
  private raf = 0
  private wall = 0
  private audio?: AudioContext
  onError: (e: string) => void = () => {}
  snapshot = () => this.clock
  subscribe = (fn: () => void) => {
    this.listeners.add(fn)
    return () => {
      this.listeners.delete(fn)
    }
  }
  private update(patch: Partial<Clock>) {
    this.clock = { ...this.clock, ...patch }
    for (const fn of this.listeners) fn()
  }
  private slot(trackId: string) {
    let slot = this.slots.get(trackId)
    if (!slot) {
      const video = document.createElement('video')
      video.playsInline = true
      video.preload = 'auto'
      slot = { video, url: '', storageId: '', span: null, cued: '' }
      this.slots.set(trackId, slot)
      this.connect()
    }
    return slot
  }
  private unload(slot: Slot) {
    const v = slot.video
    v.onseeked = v.onloadeddata = v.onerror = null
    v.pause()
    v.removeAttribute('src')
    v.load()
    if (slot.url) URL.revokeObjectURL(slot.url)
    slot.url = slot.storageId = slot.cued = ''
  }
  private release(keep = new Set<string>()) {
    for (const [id, slot] of this.slots) {
      if (keep.has(id)) continue
      this.unload(slot)
      slot.output?.source.disconnect()
      slot.output?.gain.disconnect()
      this.slots.delete(id)
    }
  }
  /** Routes every element through its track gain and applies mute and solo. */
  private connect() {
    for (const { track, audible } of this.timeline.sources) {
      const slot = this.slots.get(track.id)
      if (!slot) continue
      if (this.audio && !slot.output) {
        const source = this.audio.createMediaElementSource(slot.video),
          gain = this.audio.createGain()
        source.connect(gain).connect(this.audio.destination)
        slot.output = { source, gain }
      }
      slot.video.muted = !audible
    }
    this.level(this.clock.time)
  }
  /** Applies track gain and clip fades at t. The short ramp avoids audible steps between frames. */
  private level(t: number) {
    if (!this.audio) return
    for (const { track, type } of this.timeline.sources) {
      const slot = this.slots.get(track.id)
      if (!slot?.output) continue
      const { span } = slot
      // An idle audio track rests at zero, so a clip that fades in does not start with a click.
      const fade =
        span?.kind === 'audio'
          ? fadeGain(t - span.start, span.end - span.start, span.clip)
          : type === 'audio'
            ? 0
            : 1
      slot.output.gain.gain.setTargetAtTime(track.gain * fade, this.audio.currentTime, 0.008)
    }
  }
  attach(canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d', { alpha: false })
    return () => {
      this.pause()
      this.release()
      this.ctx = null
    }
  }
  load(p: Project) {
    const reset = this.project.id !== p.id
    this.project = p
    this.timeline = compile(p)
    this.release(new Set(reset ? [] : p.sequence.tracks.map((t) => t.id)))
    this.connect()
    this.seek(reset ? 0 : this.clock.time)
  }
  pause = () => {
    this.generation++
    cancelAnimationFrame(this.raf)
    for (const { video } of this.slots.values()) video.pause()
    this.update({ playing: false })
  }
  toggle = () => {
    if (this.clock.playing) {
      this.seek(this.clock.time)
      return
    }
    if (!this.timeline.total) return
    if (!this.audio && 'AudioContext' in window) {
      this.audio = new AudioContext()
      this.connect()
    }
    void this.audio?.resume().catch(() => this.onError('Unable to start audio playback.'))
    this.seek(this.clock.time === this.timeline.total ? 0 : this.clock.time, true)
  }
  loop = () => this.update({ loop: !this.clock.loop })
  speed = (speed: number) => {
    for (const { video } of this.slots.values()) video.playbackRate = speed
    this.update({ speed })
  }
  step = (delta: number) => {
    const fps = this.project.canvas.fps
    const t = this.clock.time
    const index = t === this.timeline.total && delta < 0 ? frameAt(t - 1, fps) : frameAt(t, fps) + delta
    this.seek(frameUs(index, fps))
  }
  /** Clips that must play at t: visible picture, or sound from a hidden track. */
  private needed(t: number) {
    return this.timeline.sources.flatMap((lane): SourceLayer[] => {
      const at = lane.evaluate(t)
      return at && (lane.visible || (lane.audible && at.asset.audio)) ? [at] : []
    })
  }
  private prepare(slot: Slot, at: SourceLayer, file: File, done: () => void, fail: () => void) {
    const v = slot.video
    const changed = slot.storageId !== at.asset.storageId
    if (changed) {
      this.unload(slot)
      slot.storageId = at.asset.storageId
      slot.url = URL.createObjectURL(file)
      v.src = slot.url
    }
    let settled = false
    const ready = () => {
      if (settled || v.seeking || v.readyState < 2) return
      settled = true
      v.onseeked = v.onloadeddata = null
      done()
    }
    v.onerror = fail
    v.onseeked = ready
    v.onloadeddata = ready
    const target = position(at)
    if (changed || Math.abs(v.currentTime - target) > 0.0000001) v.currentTime = target
    else ready()
  }
  /** Video layers show their element's current frame. Titles are evaluated at t. */
  private draw(t: number) {
    if (!this.ctx) return
    const at = Math.min(t, this.timeline.total - 1)
    const layers = this.timeline.lanes.flatMap((lane): Drawable[] => {
      if (!lane.visible) return []
      if (lane.type === 'title') {
        const layer = lane.evaluate(at)
        if (!layer) return []
        const { title, durationUs } = layer.clip
        return [{ title, localUs: layer.localUs, durationUs }]
      }
      const slot = this.slots.get(lane.track.id)
      return slot?.span?.kind === 'media' ? [{ image: slot.video, visual: slot.span.clip.visual }] : []
    })
    compose(this.ctx, layers, this.project.canvas)
  }
  seek = (requested: number, play = false) => {
    const { total } = this.timeline
    const t = clamp(Math.round(requested), 0, total)
    const generation = ++this.generation
    cancelAnimationFrame(this.raf)
    for (const slot of this.slots.values()) {
      const v = slot.video
      v.pause()
      v.onseeked = v.onloadeddata = v.onerror = null
      slot.span = null
      slot.cued = ''
    }
    const needed = total ? this.needed(Math.min(t, total - 1)) : []
    const available = needed.filter((at) => media(at.asset))
    const missing = available.length < needed.length
    this.update({ time: t, playing: play && !missing && t < total })
    const fail = () => {
      if (generation !== this.generation) return
      this.pause()
      this.onError('Preview failed. Check the media file and browser codec support.')
    }
    // Wait for every layer, so a composite never mixes frames from two positions.
    let pending = available.length
    const start = () => {
      this.draw(t)
      if (!this.clock.playing) return
      this.level(t)
      const active = [...this.slots.values()].filter((s) => s.span)
      void Promise.all(
        active.map(({ video }) => {
          video.playbackRate = this.clock.speed
          return video.play()
        }),
      ).then(() => {
        this.wall = performance.now()
        this.tick(generation)
      }, fail)
    }
    for (const at of available) {
      const slot = this.slot(at.trackId)
      // Set first. An element already at the position completes at once and draws.
      slot.span = at
      this.prepare(
        slot,
        at,
        media(at.asset)!.file,
        () => {
          if (generation === this.generation && --pending === 0) start()
        },
        fail,
      )
    }
    if (!available.length) start()
    if (missing) this.onError('Media missing. Relink the original file in the library.')
  }
  /** Brings slots in line with the timeline at t. Returns a time that needs a full resync, if any. */
  private advance(t: number, generation: number) {
    const needed = new Map(this.needed(t).map((at) => [at.trackId, at]))
    for (const lane of this.timeline.sources) {
      const at = needed.get(lane.track.id)
      const slot = this.slots.get(lane.track.id)
      const current = slot?.span
      if (!at) {
        if (slot && current) {
          slot.video.pause()
          slot.span = null
        }
      } else if (slot && current?.clip.id !== at.clip.id) {
        const v = slot.video
        // A split without a source discontinuity should not restart playback.
        const continuous =
          current &&
          !v.ended &&
          current.asset.id === at.asset.id &&
          current.end === at.start &&
          current.clip.outUs === at.clip.inUs
        if (continuous) slot.span = at
        else if (!current && slot.cued === at.clip.id && v.readyState >= 2 && !v.seeking) {
          slot.span = at
          v.playbackRate = this.clock.speed
          void v.play().catch(() => {
            if (generation === this.generation) this.seek(this.clock.time, true)
          })
        } else return at.start
      } else if (!slot) return at.start
    }
  }
  /** Loads the next clip of an idle track early, so a layer can enter without pausing the others. */
  private cue(t: number) {
    for (const lane of this.timeline.sources) {
      const next = lane.spans[lane.locate(t)]
      if (!next || next.start <= t || next.start - t > cueAhead * this.clock.speed) continue
      if (!lane.visible && !(lane.audible && next.asset.audio)) continue
      const file = media(next.asset)?.file
      const slot = this.slot(lane.track.id)
      if (!file || slot.span || slot.cued === next.clip.id) continue
      this.prepare(
        slot,
        { ...next, sourceUs: next.clip.inUs },
        file,
        () => {},
        () => {},
      )
      slot.cued = next.clip.id
    }
  }
  private tick(generation: number) {
    if (generation !== this.generation || !this.clock.playing) return
    const now = performance.now(),
      elapsed = (now - this.wall) * 1000 * this.clock.speed
    this.wall = now
    // The lowest playing video layer is the clock, else the first playing audio clip. Gaps run on wall time.
    const active = this.timeline.sources.flatMap((lane) => this.slots.get(lane.track.id) ?? [])
    const master = active.find((s) => s.span && !s.video.ended && !s.video.paused)
    const measured = master ? timeOf(master.span!, master.video) : this.clock.time + elapsed
    const t = Math.max(this.clock.time, Math.round(measured))
    if (t >= this.timeline.total) {
      if (this.clock.loop) this.seek(0, true)
      else this.seek(this.timeline.total)
      return
    }
    const resync = this.advance(t, generation)
    if (resync !== undefined) {
      this.seek(resync, true)
      return
    }
    for (const slot of active) {
      if (!slot.span || slot === master || slot.video.seeking || slot.video.ended) continue
      const drift = timeOf(slot.span, slot.video) - t
      const { speed } = this.clock
      if (Math.abs(drift) > 0.3 * US) slot.video.currentTime += -drift / US
      else slot.video.playbackRate = Math.abs(drift) > 0.03 * US ? speed * (drift > 0 ? 0.95 : 1.05) : speed
    }
    if (master) master.video.playbackRate = this.clock.speed
    this.level(t)
    this.cue(t)
    if (active.every((s) => !s.span || s.video.readyState >= 2)) this.draw(t)
    this.update({ time: t })
    this.raf = requestAnimationFrame(() => this.tick(generation))
  }
}
export const player = new Player()
