import { samplePalette } from '../renderer/palette'
import { voiceFilters } from '../audio/voice'
import { compose, shownAt, titleAt, type Drawable } from '../renderer/compose'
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
import { levelAt } from '../audio/fade'
import { media } from '../media/library'
import { newProject, type Clip, type Project } from '../../types/project'

type Clock = { time: number; playing: boolean; loop: boolean; speed: number }
/**
 * Two media elements per video or audio track. One plays while the other loads the next clip, and both play
 * during a cross-dissolve.
 */
type Slot = {
  trackId: string
  video: HTMLVideoElement
  url: string
  storageId: string
  span: SourceSpan | null
  cued: string
  output?: {
    source: MediaElementAudioSourceNode
    filters: BiquadFilterNode[]
    gain: GainNode
    clear: boolean
  }
}
const cueAhead = 1.5 * US
/** The light copy plays in place of the file when there is one. It starts at zero. */
const playable = (asset: SourceSpan['asset']) => media(asset)?.light ?? media(asset)?.file
const keyOf = (asset: SourceSpan['asset']) => asset.storageId + (media(asset)?.light ? '+light' : '')
const firstOf = (asset: SourceSpan['asset']) => (media(asset)?.light ? 0 : Math.max(0, asset.firstUs))
const position = (at: SourceLayer) => sampleTime(at.sourceUs, at.sourceOut, firstOf(at.asset))
const timeOf = (span: SourceSpan, v: HTMLVideoElement) =>
  span.start +
  Math.round((Math.round(v.currentTime * US) - firstOf(span.asset) - span.clip.inUs) / span.clip.speed)

/** The same filter without any effect. */
const neutral = (f: (typeof voiceFilters)[number]) => ({
  type: f.type,
  Q: f.Q,
  frequency: f.type === 'highpass' ? 0 : f.frequency,
  gain: 0,
})
/** The next clip goes on exactly where this one stops in the same file. */
const continues = (span: SourceSpan, next: SourceSpan) =>
  span.asset.id === next.asset.id &&
  span.end === next.start &&
  span.clip.outUs === next.clip.inUs &&
  span.clip.speed === next.clip.speed &&
  span.clip.clear === next.clip.clear &&
  !next.lead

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
  private slotsOf(trackId: string) {
    return [0, 1].flatMap((n) => this.slots.get(trackId + '/' + n) ?? [])
  }
  /** An element of the track that is not playing, preferring one that already holds the file. */
  private idle(trackId: string, storageId: string) {
    const free = this.slotsOf(trackId).filter((s) => !s.span)
    let slot = free.find((s) => s.storageId === storageId)
    if (!slot && this.slotsOf(trackId).length === 2) slot = free[0]
    if (!slot) {
      const video = document.createElement('video')
      video.playsInline = true
      video.preload = 'auto'
      slot = { trackId, video, url: '', storageId: '', span: null, cued: '' }
      this.slots.set(trackId + '/' + this.slotsOf(trackId).length, slot)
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
      if (keep.has(slot.trackId)) continue
      this.unload(slot)
      slot.output?.source.disconnect()
      slot.output?.gain.disconnect()
      this.slots.delete(id)
    }
  }
  /** Routes every element through its own gain and applies mute and solo. */
  private connect() {
    for (const lane of this.timeline.sources)
      for (const slot of this.slotsOf(lane.track.id)) {
        if (this.audio && !slot.output) {
          const source = this.audio.createMediaElementSource(slot.video),
            gain = this.audio.createGain()
          const filters = voiceFilters.map((f) => new BiquadFilterNode(this.audio!, neutral(f)))
          let last: AudioNode = source
          for (const filter of filters) last = last.connect(filter)
          last.connect(gain).connect(this.audio.destination)
          slot.output = { source, filters, gain, clear: false }
        }
        slot.video.muted = !lane.audible
      }
    this.level(this.clock.time)
  }
  /** Applies track gain, fades and dissolves at t. The short ramp avoids audible steps between frames. */
  private level(t: number) {
    if (!this.audio) return
    for (const { track } of this.timeline.sources)
      for (const { span, output } of this.slotsOf(track.id)) {
        if (output && span && output.clear !== span.clip.clear) {
          output.clear = span.clip.clear
          voiceFilters.forEach((f, i) => {
            const { frequency, gain } = output.clear ? f : neutral(f)
            output.filters[i]!.frequency.value = frequency
            output.filters[i]!.gain.value = gain
          })
        }
        // An idle element rests at zero, so a clip that fades in does not start with a click.
        output?.gain.gain.setTargetAtTime(
          span ? track.gain * levelAt(span, t) : 0,
          this.audio.currentTime,
          0.008,
        )
      }
  }
  // Setting a canvas dimension clears it. Size it before the first draw, even when a
  // project is restored faster than the view can commit the new dimensions.
  private sizeCanvas(canvas: HTMLCanvasElement) {
    const { width, height } = this.project.canvas
    if (canvas.width !== width) canvas.width = width
    if (canvas.height !== height) canvas.height = height
  }
  attach(canvas: HTMLCanvasElement) {
    this.sizeCanvas(canvas)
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
    if (this.ctx) this.sizeCanvas(this.ctx.canvas)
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
  /** Plays an element at the speed of its clip and of the preview. Browsers keep the pitch. */
  private pace({ video, span }: Slot, correction = 1) {
    const rate = this.clock.speed * (span?.clip.speed ?? 1) * correction
    if (video.playbackRate !== rate) video.playbackRate = rate
  }
  loop = () => this.update({ loop: !this.clock.loop })
  speed = (speed: number) => {
    this.update({ speed })
    for (const slot of this.slots.values()) if (slot.span) this.pace(slot)
  }
  step = (delta: number) => {
    const fps = this.project.canvas.fps
    const t = this.clock.time
    const index = t === this.timeline.total && delta < 0 ? frameAt(t - 1, fps) : frameAt(t, fps) + delta
    this.seek(frameUs(index, fps))
  }
  /** Clips that must play at t: visible picture, or sound from a hidden track. */
  private needed(t: number) {
    return this.timeline.sources.flatMap((lane) =>
      (lane.playing(t) as SourceLayer[]).filter((at) => lane.visible || (lane.audible && at.asset.audio)),
    )
  }
  private prepare(slot: Slot, at: SourceLayer, file: File, done: () => void, fail: () => void) {
    const v = slot.video
    const changed = slot.storageId !== keyOf(at.asset)
    if (changed) {
      this.unload(slot)
      slot.storageId = keyOf(at.asset)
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
        return layer ? [titleAt(layer.clip, at)] : []
      }
      const layer = lane.type === 'video' && lane.layer(at)
      if (!layer) return []
      const shown = ({ clip }: { clip: Clip }) => {
        const slot = this.slotsOf(lane.track.id).find((s) => s.span?.clip.id === clip.id)
        return slot && shownAt(slot.video, clip, at)
      }
      const incoming = shown(layer),
        outgoing = layer.kind === 'dissolve' && shown(layer.outgoing)
      if (layer.kind === 'dissolve' && incoming && outgoing)
        return [{ outgoing, incoming, progress: layer.progress, kind: layer.transition }]
      return incoming ? [incoming] : []
    })
    try {
      compose(this.ctx, layers, this.project.canvas)
    } catch (error) {
      this.pause()
      this.onError('Preview failed. ' + (error instanceof Error ? error.message : String(error)))
    }
  }
  sampleColors() {
    if (!this.ctx || !this.timeline.total || this.ctx.canvas.getAttribute('aria-busy') === 'true')
      throw Error('Wait for a frame in Preview, then try again.')
    return samplePalette(this.ctx.canvas)
  }
  private busy(value: boolean) {
    this.ctx?.canvas.setAttribute('aria-busy', String(value))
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
    // Until then the canvas still shows the picture from before.
    this.busy(pending > 0)
    let freshVideo = false
    const start = () => {
      this.draw(t)
      this.busy(false)
      if (!this.clock.playing) {
        // WebKit can fire loadeddata before the first frame is ready to draw on the canvas.
        if (freshVideo)
          this.raf = requestAnimationFrame(() => {
            if (generation === this.generation) this.draw(t)
          })
        return
      }
      this.level(t)
      const active = [...this.slots.values()].filter((s) => s.span)
      void Promise.all(
        active.map((slot) => {
          this.pace(slot)
          return slot.video.play()
        }),
      ).then(() => {
        this.wall = performance.now()
        this.tick(generation)
      }, fail)
    }
    for (const at of available) {
      const slot = this.idle(at.trackId, keyOf(at.asset))!
      // Set first. An element already at the position completes at once and draws.
      slot.span = at
      if (at.asset.kind === 'video' && slot.video.readyState < 2) freshVideo = true
      this.prepare(
        slot,
        at,
        playable(at.asset)!,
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
    const waiting = new Map(this.needed(t).map((at) => [at.clip.id, at]))
    for (const slot of this.slots.values()) if (slot.span) this.keep(slot, waiting)
    for (const at of waiting.values()) {
      const slot = this.slotsOf(at.trackId).find((s) => !s.span && s.cued === at.clip.id)
      if (!slot || slot.video.readyState < 2 || slot.video.seeking) return at.from
      slot.span = at
      slot.cued = ''
      this.pace(slot)
      void slot.video.play().catch(() => {
        if (generation === this.generation) this.seek(this.clock.time, true)
      })
    }
  }
  /** Takes the clip of a playing slot off the waiting list, or frees the slot when its clip is over. */
  private keep(slot: Slot, waiting: Map<string, SourceLayer>) {
    const { video, span } = slot
    if (!span || waiting.delete(span.clip.id)) return
    // A split without a source discontinuity should not restart playback.
    const next = [...waiting.values()].find((at) => at.trackId === slot.trackId && continues(span, at))
    if (next && !video.ended) {
      slot.span = next
      waiting.delete(next.clip.id)
      return
    }
    video.pause()
    slot.span = null
  }
  /** Loads the next clip of each track early, so it can start without pausing the others. */
  private cue(t: number) {
    for (const lane of this.timeline.sources) {
      const i = lane.locate(t),
        next = [lane.spans[i], lane.spans[i + 1]].find((s) => s && s.from > t)
      if (!next || next.from - t > cueAhead * this.clock.speed) continue
      if (!lane.visible && !(lane.audible && next.asset.audio)) continue
      const slots = this.slotsOf(lane.track.id)
      if (slots.some((s) => s.cued === next.clip.id || (s.span && continues(s.span, next)))) continue
      const file = playable(next.asset)
      const slot = file && this.idle(lane.track.id, keyOf(next.asset))
      if (!slot) continue
      this.prepare(
        slot,
        { ...next, sourceUs: next.sourceIn },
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
    const active = this.timeline.sources.flatMap((lane) =>
      this.slotsOf(lane.track.id).sort((a, b) => (a.span?.start ?? 0) - (b.span?.start ?? 0)),
    )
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
      if (Math.abs(drift) > 0.3 * US) slot.video.currentTime -= (drift * slot.span.clip.speed) / US
      else this.pace(slot, Math.abs(drift) > 0.03 * US ? (drift > 0 ? 0.95 : 1.05) : 1)
    }
    if (master) this.pace(master)
    this.level(t)
    this.cue(t)
    if (active.every((s) => !s.span || s.video.readyState >= 2)) this.draw(t)
    this.update({ time: t })
    this.raf = requestAnimationFrame(() => this.tick(generation))
  }
}
export const player = new Player()
