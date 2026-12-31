import type {
  Asset,
  AudioClip,
  AudioTrack,
  BlendMode,
  Clip,
  Key,
  Level,
  Look,
  Mask,
  Motion,
  Pose,
  Project,
  Ramp,
  Title,
  TitleClip,
  TitleTrack,
  Track,
  Transition,
  VideoTrack,
  Visual,
} from '../../types/project'
import {
  maxCanvasEdge,
  maxClips,
  maxSpeed,
  maxTime,
  maxTracks,
  minSpeed,
  newAudioTrack,
  newTitle,
  newTitleTrack,
  newTrack,
  newVisual,
  uid,
  toneKeys as tones,
} from '../../types/project'
import { newLook, tonesOf } from '../../config/effects'

export const US = 1_000_000
export const frameUs = (frame: number, fps: number) => Math.round((frame * US) / fps)
/** Absolute source position. Frame offsets start at zero and use the source's nominal rate. */
export function parseSourceTime(text: string, fps: number): number | null {
  const value = text.trim()
  const frames = /^(\d+)\s*f$/i.exec(value)
  if (frames) {
    const count = Number(frames[1])
    if (!Number.isSafeInteger(count) || !Number.isFinite(fps) || fps <= 0) return null
    const us = frameUs(count, fps)
    return Number.isSafeInteger(us) ? us : null
  }
  const seconds = /^((?:\d+(?:[.,]\d*)?|[.,]\d+)(?:e[+-]?\d+)?)\s*s?$/i.exec(value)
  if (!seconds) return null
  const us = Math.round(Number(seconds[1]!.replace(',', '.')) * US)
  return Number.isSafeInteger(us) ? us : null
}
/** Rounding can add up to this much along a row of clips. It is far less than a frame. */
const drift = 20
/** Frames in a video of this length. A length that is over by rounding only does not get another frame. */
export const frameCount = (total: number, fps: number) => Math.max(1, Math.ceil(((total - drift) * fps) / US))
export const frameAt = (time: number, fps: number) => Math.floor(((time + drift) * fps) / US)
// A rounded microsecond can fall just before the original rational packet timestamp.
// Bias only the source lookup, never the presentation timestamps or edit bounds.
export function sampleTime(sourceUs: number, outUs: number, firstUs: number) {
  return (Math.min(sourceUs + 1, outUs - 0.5) + firstUs) / US
}
export type AnyClip = Clip | AudioClip | TitleClip
export const duration = (c: AnyClip) => c.durationUs
/** Source time that a clip shows at a timeline time. */
export const sourceAt = (c: Clip | AudioClip, t: number) => c.inUs + Math.round((t - c.startUs) * c.speed)
/** Unused source in front of and behind a clip, in timeline time. */
const spareHead = (c: Clip | AudioClip) => Math.floor(c.inUs / c.speed)
const spareTail = (c: Clip | AudioClip, sourceLength: number) =>
  Math.floor((sourceLength - c.outUs) / c.speed)
export const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(n, max))
export function timecode(t: number, fps: number) {
  const f = frameAt(Math.max(0, t), fps)
  return [Math.floor(f / (fps * 3600)), Math.floor(f / (fps * 60)) % 60, Math.floor(f / fps) % 60, f % fps]
    .map((n) => String(n).padStart(2, '0'))
    .join(':')
}
/** Volume of a clip from its points at a timeline time. The first and last points hold outside. */
export function pointGain({ levels, startUs }: Clip | AudioClip, t: number) {
  if (!levels.length) return 1
  const local = t - startUs
  let lo = 0,
    hi = levels.length
  while (lo < hi) {
    const m = (lo + hi) >>> 1
    if (levels[m]!.at <= local) lo = m + 1
    else hi = m
  }
  const a = levels[lo - 1] ?? levels[lo]!,
    b = levels[lo] ?? a
  return b.at > a.at ? a.gain + ((b.gain - a.gain) * (local - a.at)) / (b.at - a.at) : a.gain
}
export const clipEnd = (c: AnyClip) => c.startUs + duration(c)
export type State = Pose & { rotation: number; opacity: number }
const still: State = { scale: 1, x: 0, y: 0, rotation: 0, opacity: 1 }
const curves: Record<Key['ease'], (n: number) => number> = {
  smooth: (n) => n * n * (3 - 2 * n),
  linear: (n) => n,
  in: (n) => n ** 3,
  out: (n) => 1 - (1 - n) ** 3,
  hold: () => 0,
}
/** Values between keys. The first and last keys hold outside their range. */
function between(keys: readonly Key[], local: number): State {
  const next = keys.findIndex((k) => k.at > local)
  const a = keys[next < 0 ? keys.length - 1 : Math.max(0, next - 1)]!,
    b = next < 0 ? a : keys[next]!
  const n = b.at > a.at ? curves[a.ease](clamp((local - a.at) / (b.at - a.at), 0, 1)) : 0
  const mix = (key: keyof State) => a[key] + (b[key] - a[key]) * n
  return { scale: mix('scale'), x: mix('x'), y: mix('y'), rotation: mix('rotation'), opacity: mix('opacity') }
}
/**
 * Movement of a clip at t. Steady movement goes on at the same speed in the parts of a transition outside
 * the clip.
 */
export function poseAt(clip: Clip | TitleClip, t: number): State {
  if (!clip.motion) return still
  if ('keys' in clip.motion) return between(clip.motion.keys, t - clip.startUs)
  const { from, to } = clip.motion
  const progress = (t - clip.startUs) / duration(clip)
  const mix = (key: keyof Pose) => from[key] + (to[key] - from[key]) * progress
  return { ...still, scale: Math.max(0.05, mix('scale')), x: mix('x'), y: mix('y') }
}
type Assets = Map<string, Asset>
// Mute always wins. A solo on any track silences the tracks without one.
const heard = (track: VideoTrack | AudioTrack, soloed: boolean) => !track.muted && (!soloed || track.solo)
function indexSpans<S extends { start: number; end: number }>(spans: S[]) {
  // Index of the first span ending after t. Spans are sorted and never overlap.
  function locate(t: number) {
    let lo = 0,
      hi = spans.length
    while (lo < hi) {
      const m = (lo + hi) >>> 1
      if (spans[m]!.end <= t) lo = m + 1
      else hi = m
    }
    return lo
  }
  const at = (t: number) => {
    const span = spans[locate(t)]
    return span && t >= span.start ? span : null
  }
  return { spans, locate, at, end: spans.at(-1)?.end ?? 0 }
}
const joined = (clips: readonly Clip[], i: number) =>
  i > 0 && i < clips.length && clipEnd(clips[i - 1]!) === clips[i]!.startUs
/**
 * Half length of the cross-dissolve in front of each clip, or 0. A dissolve is centred on the cut and needs
 * unused source on both sides. It never overlaps another dissolve on the same clip. When later edits leave
 * less room it gets shorter, and it stops when the two clips are no longer next to each other.
 */
function dissolves(clips: readonly Clip[], assets: Assets) {
  const halves: number[] = []
  clips.forEach((clip, i) => {
    const previous = clips[i - 1]
    if (!previous || !clip.dissolve || clip.dissolve.fromId !== previous.id || !joined(clips, i)) {
      halves.push(0)
      return
    }
    const spare = spareTail(previous, assets.get(previous.assetId)!.duration)
    const free = duration(previous) - halves[i - 1]!
    halves.push(
      Math.max(0, Math.min(Math.floor(clip.dissolve.us / 2), spare, spareHead(clip), free, duration(clip))),
    )
  })
  return halves
}
/** Range that a clip is on screen or heard, including its dissolves, in timeline and source time. */
const reach = (clip: Clip | AudioClip, lead = 0, tail = 0) => ({
  lead,
  tail,
  from: clip.startUs - lead,
  to: clipEnd(clip) + tail,
  sourceIn: clip.inUs - Math.round(lead * clip.speed),
  sourceOut: clip.outUs + Math.round(tail * clip.speed),
})
/** Clips of a lane that are active at t. There are two during a dissolve, the outgoing one first. */
function playing<S extends { from: number; to: number; start: number; clip: Clip | AudioClip }>(
  { spans, locate }: { spans: S[]; locate: (t: number) => number },
  t: number,
) {
  const i = locate(t)
  return spans
    .slice(Math.max(0, i - 1), i + 2)
    .filter((s) => t >= s.from && t < s.to)
    .map((s) => ({ ...s, sourceUs: sourceAt(s.clip, t) }))
}
function compileVideo(track: VideoTrack, trackIndex: number, assets: Assets, soloed: boolean) {
  const halves = dissolves(track.clips, assets)
  const lane = indexSpans(
    track.clips.map((clip, index) => {
      const asset = assets.get(clip.assetId)
      if (asset?.kind !== 'video') throw Error('Unknown source')
      const start = clip.startUs
      return {
        kind: 'media' as const,
        ...reach(clip, halves[index], halves[index + 1]),
        start,
        end: clipEnd(clip),
        index,
        trackIndex,
        trackId: track.id,
        asset,
        clip,
      }
    }),
  )
  function evaluate(t: number) {
    const span = lane.at(t)
    return span && { ...span, sourceUs: sourceAt(span.clip, t) }
  }
  function layer(t: number) {
    const [first, second] = playing(lane, t)
    if (!first || !second) return first ?? null
    const progress = (t - second.from) / (first.to - second.from)
    const transition = second.clip.dissolve?.kind ?? 'dissolve'
    return { ...second, kind: 'dissolve' as const, transition, outgoing: first, progress }
  }
  return {
    ...lane,
    type: 'video' as const,
    track,
    evaluate,
    playing: (t: number) => playing(lane, t),
    layer,
    visible: track.visible,
    audible: heard(track, soloed),
  }
}
function compileAudio(track: AudioTrack, trackIndex: number, assets: Assets, soloed: boolean) {
  const lane = indexSpans(
    track.clips.map((clip, index) => {
      const asset = assets.get(clip.assetId)
      if (asset?.kind !== 'audio') throw Error('Unknown source')
      const start = clip.startUs
      return {
        kind: 'audio' as const,
        ...reach(clip),
        start,
        end: clipEnd(clip),
        index,
        trackIndex,
        trackId: track.id,
        asset,
        clip,
      }
    }),
  )
  function evaluate(t: number) {
    const span = lane.at(t)
    return span && { ...span, sourceUs: sourceAt(span.clip, t) }
  }
  return {
    ...lane,
    type: 'audio' as const,
    track,
    evaluate,
    playing: (t: number) => playing(lane, t),
    visible: false as const,
    audible: heard(track, soloed),
  }
}
function compileTitles(track: TitleTrack, trackIndex: number) {
  const lane = indexSpans(
    track.clips.map((clip, index) => ({
      kind: 'title' as const,
      start: clip.startUs,
      end: clipEnd(clip),
      index,
      trackIndex,
      trackId: track.id,
      clip,
    })),
  )
  function evaluate(t: number) {
    const span = lane.at(t)
    return span && { ...span, localUs: t - span.start }
  }
  return { ...lane, type: 'title' as const, track, evaluate, visible: track.visible }
}
export function compile(p: Project) {
  const assets = new Map(p.assets.map((a) => [a.id, a]))
  const { tracks } = p.sequence
  const soloed = tracks.some((t) => t.type !== 'title' && t.solo)
  const lanes = tracks.map((track, i) =>
    track.type === 'video'
      ? compileVideo(track, i, assets, soloed)
      : track.type === 'audio'
        ? compileAudio(track, i, assets, soloed)
        : compileTitles(track, i),
  )
  const videos = lanes.filter((lane) => lane.type === 'video')
  /** Every track that can be heard. Video tracks come first. */
  const sources = [...videos, ...lanes.filter((lane) => lane.type === 'audio')]
  const spans: Span[] = lanes.flatMap((lane): Span[] => lane.spans)
  // Hidden and muted tracks still hold their time.
  const total = lanes.reduce((end, lane) => Math.max(end, lane.end), 0)
  /** Visible clips and titles at t, from the bottom layer to the top layer. */
  function layers(t: number): Layer[] {
    return lanes.flatMap((lane): Layer[] => {
      if (lane.type === 'audio' || !lane.visible) return []
      const at = lane.type === 'video' ? lane.layer(t) : lane.evaluate(t)
      return at ? [at] : []
    })
  }
  /** Topmost visible video clip at t. */
  function evaluate(t: number) {
    return videos.reduce<MediaLayer | null>((top, lane) => (lane.visible && lane.evaluate(t)) || top, null)
  }
  const sound = sources.some((lane) => lane.audible && lane.spans.some((s) => s.asset.audio))
  return { lanes, videos, sources, spans, total, layers, evaluate, sound }
}
export type Timeline = ReturnType<typeof compile>
export type VideoLane = ReturnType<typeof compileVideo>
export type TitleLane = ReturnType<typeof compileTitles>
export type AudioLane = ReturnType<typeof compileAudio>
export type Lane = VideoLane | AudioLane | TitleLane
export type MediaSpan = VideoLane['spans'][number]
export type TitleSpan = TitleLane['spans'][number]
export type AudioSpan = AudioLane['spans'][number]
/** A clip with a media file. */
export type SourceSpan = MediaSpan | AudioSpan
export type Span = SourceSpan | TitleSpan
export type MediaLayer = MediaSpan & { sourceUs: number }
export type SourceLayer = SourceSpan & { sourceUs: number }
export type TitleLayer = TitleSpan & { localUs: number }
export type DissolveLayer = Extract<ReturnType<VideoLane['layer']>, { kind: 'dissolve' }>
export type Layer = MediaLayer | DissolveLayer | TitleLayer

/**
 * Same-track collision policy. A clip lands in the free gap nearest to the requested start, so an
 * existing clip is never overwritten or pushed. Ties resolve to the earlier position.
 */
export function freeStart(clips: readonly AnyClip[], length: number, wanted: number) {
  const target = Math.max(0, Math.round(wanted))
  let best = Infinity,
    from = 0
  for (let i = 0; i <= clips.length; i++) {
    const to = clips[i]?.startUs ?? Infinity
    if (to - from >= length) {
      const start = clamp(target, from, to - length)
      if (Math.abs(start - target) < Math.abs(best - target)) best = start
    }
    if (clips[i]) from = clipEnd(clips[i]!)
  }
  return best
}
/** Offset that aligns the closest edge with a snap point, or 0 when none is within the threshold. */
export function snap(edges: readonly number[], points: Iterable<number>, threshold: number) {
  let best = 0,
    distance = threshold
  for (const point of points)
    for (const edge of edges)
      if (Math.abs(point - edge) < distance) {
        distance = Math.abs(point - edge)
        best = point - edge
      }
  return best
}

// Every command that alters clips goes through these checks, including commands from shortcuts.
function editable(p: Project, id: string) {
  for (const track of p.sequence.tracks) {
    const clips: AnyClip[] = track.clips
    const index = clips.findIndex((c) => c.id === id)
    if (index >= 0) return track.locked ? undefined : { track, clips, index, clip: clips[index]! }
  }
}
function editableVideo(p: Project, id: string) {
  const at = editable(p, id)
  if (at && 'visual' in at.clip) return { ...at, clip: at.clip }
}
function editableTitle(p: Project, id: string) {
  const at = editable(p, id)
  if (at && 'title' in at.clip) return { ...at, clip: at.clip }
}
function shiftLevels(clip: AnyClip, delta: number) {
  if (!delta) return
  if ('levels' in clip) clip.levels = clip.levels.map((p) => ({ ...p, at: Math.round(p.at - delta) }))
  if ('colors' in clip) clip.colors = clip.colors.map((p) => ({ ...p, at: Math.round(p.at - delta) }))
}
/** Keeps keyframes and volume points on the same picture when a clip gets longer or shorter. */
function scaleTimes(clip: Clip | AudioClip, scale: number) {
  clip.levels = clip.levels.map((p) => ({ ...p, at: Math.round(p.at * scale) }))
  if ('colors' in clip) clip.colors = clip.colors.map((p) => ({ ...p, at: Math.round(p.at * scale) }))
  if ('motion' in clip && clip.motion && 'keys' in clip.motion)
    clip.motion = { keys: clip.motion.keys.map((k) => ({ ...k, at: Math.round(k.at * scale) })) }
}
function shiftMotion(clip: AnyClip, delta: number) {
  if (delta && 'motion' in clip && clip.motion && 'keys' in clip.motion)
    clip.motion = { keys: clip.motion.keys.map((k) => ({ ...k, at: Math.round(k.at - delta) })) }
}
/** Keeps keyframes and volume points on the same picture when the start of their clip moves by delta. */
function shiftKeys(clip: AnyClip, delta: number) {
  shiftLevels(clip, delta)
  shiftMotion(clip, delta)
}
// Titles and audio are timed to the picture, so an edit to one never shifts the others.
/**
 * Lengths are whole microseconds and most frames are not, so a row of clips can drift past the frame that it
 * should start on. That frame would still show the clip before. This takes the excess off the clips.
 */
function settle(track: Track, from: number, fps: number) {
  if (track.type !== 'video') return
  const { clips } = track
  for (let i = Math.max(0, from); i < clips.length; i++) {
    const clip = clips[i]!,
      end = clipEnd(clip)
    const over = end - frameUs(Math.round((end * fps) / US), fps)
    if (over <= 0 || over > drift) continue
    clip.durationUs -= over
    if (clip.speed === 1) clip.outUs -= over
    // Clips behind it stay joined.
    let next = end
    for (const c of clips.slice(i + 1)) {
      if (c.startUs !== next) break
      next = clipEnd(c)
      c.startUs -= over
    }
  }
}
/** Moves the clips behind a changed clip. */
function ripple({ canvas }: Project, track: Track, from: number, delta: number) {
  if (track.type !== 'video') return
  for (const c of track.clips.slice(from)) c.startUs += delta
  settle(track, from - 1, canvas.fps)
}
function insert(clips: AnyClip[], clip: AnyClip) {
  const index = clips.findIndex((c) => c.startUs > clip.startUs)
  clips.splice(index < 0 ? clips.length : index, 0, clip)
}
const copyOf = (clip: AnyClip): AnyClip =>
  'fadeInUs' in clip
    ? { ...clip, id: uid() }
    : 'assetId' in clip
      ? {
          ...clip,
          id: uid(),
          dissolve: null,
          visual: { ...clip.visual, crop: { ...clip.visual.crop } },
          look: { ...clip.look },
        }
      : {
          ...clip,
          id: uid(),
          title: { ...clip.title, enter: { ...clip.title.enter }, exit: { ...clip.title.exit } },
        }
const normalPace = (durationUs: number) => ({ durationUs, speed: 1, gain: 1, levels: [], clear: false })
/** Sizes that can be chosen instead of the size of the first clip. */
export const shapes = {
  'Wide 16:9': [1920, 1080],
  '4K Wide 16:9': [3840, 2160],
  'Vertical 9:16': [1080, 1920],
  '4K Vertical 9:16': [2160, 3840],
  'Square 1:1': [1080, 1080],
  'Portrait 4:5': [1080, 1350],
} as const
export const shapeOf = ({ width, height }: Project['canvas']) =>
  (Object.keys(shapes) as (keyof typeof shapes)[]).find(
    (name) => shapes[name][0] === width && shapes[name][1] === height,
  )
/** Positions and sizes are fractions, so clips and titles keep their place. */
export function setShape(p: Project, name: keyof typeof shapes) {
  ;[p.canvas.width, p.canvas.height] = shapes[name]
}
/** Add an asset at the end of a track, or in the free gap nearest to a requested time. */
export function append(p: Project, assetId: string, trackId?: string, at?: number) {
  const { tracks } = p.sequence
  const asset = p.assets.find((a) => a.id === assetId)
  if (asset?.kind !== 'video') throw Error('Missing media')
  const videos = tracks.filter((t) => t.type === 'video')
  const track = trackId ? videos.find((t) => t.id === trackId) : videos.find((t) => !t.locked)
  if (!track || track.locked) throw Error('Unlock a video track before adding clips.')
  const first = videos.every((t) => !t.clips.length)
  if (first) {
    // Wide is also the size of an empty project, so it follows the first clip. Other shapes were chosen.
    if ((shapeOf(p.canvas) ?? 'Wide 16:9') === 'Wide 16:9') {
      const ratio = Math.min(1, maxCanvasEdge / Math.max(asset.width, asset.height))
      p.canvas.width = Math.max(2, Math.round((asset.width * ratio) / 2) * 2)
      p.canvas.height = Math.max(2, Math.round((asset.height * ratio) / 2) * 2)
    }
    p.canvas.fps = clamp(Math.round(asset.fps) || 30, 1, 60)
  }
  const last = track.clips.at(-1)
  let startUs = last ? clipEnd(last) : 0
  if (at !== undefined && !first) startUs = freeStart(track.clips, asset.duration, at)
  const clip: Clip = {
    id: uid(),
    assetId,
    startUs,
    inUs: 0,
    outUs: asset.duration,
    ...normalPace(asset.duration),
    visual: newVisual(),
    dissolve: null,
    look: newLook(),
    effect: null,
    colors: [],
    motion: null,
    blend: 'normal',
    mask: null,
  }
  insert(track.clips, clip)
  settle(track, track.clips.indexOf(clip), p.canvas.fps)
  return clip.id
}
export function split(p: Project, id: string, offset: number) {
  const at = editable(p, id)
  if (!at || offset <= 0 || offset >= duration(at.clip) || !Number.isInteger(offset)) return
  const { clips, index, clip } = at
  const next = copyOf(clip)
  if ('motion' in clip && 'motion' in next && clip.motion) {
    // Both parts together move exactly as before.
    if ('keys' in clip.motion) shiftMotion(next, offset)
    else {
      const { from, to } = clip.motion
      const { scale, x, y } = poseAt(clip, clip.startUs + offset)
      clip.motion = { from, to: { scale, x, y } }
      next.motion = { from: { scale, x, y }, to }
    }
  }
  next.startUs = clip.startUs + offset
  if ('assetId' in clip && 'assetId' in next) {
    shiftLevels(next, offset)
    clip.outUs = next.inUs = clamp(sourceAt(clip, next.startUs), clip.inUs + 1, clip.outUs - 1)
  }
  next.durationUs = clip.durationUs - offset
  clip.durationUs = offset
  if ('title' in clip && 'title' in next) {
    // The text stays on screen across the cut.
    clip.title.exit.type = next.title.enter.type = 'none'
  }
  // A dissolve behind the clip now follows its second part.
  const after = clips[index + 1]
  if (after && 'visual' in after && after.dissolve?.fromId === clip.id) after.dissolve.fromId = next.id
  // The sound continues across the cut.
  if ('fadeInUs' in clip && 'fadeInUs' in next) clip.fadeOutUs = next.fadeInUs = 0
  clips.splice(index + 1, 0, next)
  return next.id
}
/** Trims one edge in source time. They ripple later clips on the same track. Other tracks stay in place. */
export function trim(p: Project, id: string, edge: 'inUs' | 'outUs', time: number) {
  const at = editableVideo(p, id)
  if (!at || !Number.isFinite(time)) return
  const { track, index, clip } = at
  const asset = p.assets.find((a) => a.id === clip.assetId)!
  const before = duration(clip),
    sourceIn = clip.inUs
  const gap = Math.min(clip.outUs - clip.inUs, Math.round(frameUs(1, p.canvas.fps) * clip.speed))
  clip[edge] =
    edge === 'inUs'
      ? clamp(Math.round(time), 0, clip.outUs - gap)
      : clamp(Math.round(time), clip.inUs + gap, asset.duration)
  clip.durationUs = Math.max(1, Math.round((clip.outUs - clip.inUs) / clip.speed))
  shiftKeys(clip, (clip.inUs - sourceIn) / clip.speed)
  ripple(p, track, index + 1, duration(clip) - before)
}
/** Whether a clip starts exactly where the clip in front of it ends. */
export const hasJoin = (lane: VideoLane, index: number) => joined(lane.track.clips, index)
/**
 * Sets the length of the transition in front of a clip, or removes it with 0. Where a clip has no unused source for
 * the overlap, it is shortened by just enough and later clips on the track close up.
 */
export function setDissolve(p: Project, id: string, us: number) {
  const at = editableVideo(p, id)
  if (!at || at.track.type !== 'video' || !Number.isFinite(us)) return
  const { index, clip } = at
  const { clips } = at.track
  if (us <= 0) {
    clip.dissolve = null
    return
  }
  if (!joined(clips, index)) return
  const assets = new Map(p.assets.map((a) => [a.id, a]))
  const previous = clips[index - 1]!
  const halves = dissolves(clips, assets)
  const spare = spareTail(previous, assets.get(previous.assetId)!.duration),
    head = spareHead(clip)
  // Shortening a clip gives source for the overlap but also uses up its length.
  const limit = (room: number, unused: number) => (room <= unused ? room : (room + unused) / 2)
  const most = Math.min(
    us / 2,
    10 * US,
    limit(duration(previous) - halves[index - 1]!, spare),
    limit(duration(clip) - (halves[index + 1] ?? 0), head),
  )
  const { fps } = p.canvas
  const half = frameUs(Math.floor((most * fps) / US + 0.01), fps)
  if (half <= 0) throw Error('These clips are too short for a transition.')
  const cutOut = Math.max(0, half - spare),
    cutIn = Math.max(0, half - head)
  // Rounded up, so there is never a microsecond too little for the overlap.
  previous.outUs -= Math.ceil(cutOut * previous.speed)
  previous.durationUs -= cutOut
  clip.inUs += Math.ceil(cutIn * clip.speed)
  clip.durationUs -= cutIn
  shiftKeys(clip, cutIn)
  clip.startUs -= cutOut
  ripple(p, at.track, index + 1, -cutOut - cutIn)
  clip.dissolve = { fromId: previous.id, us: 2 * half, kind: clip.dissolve?.kind ?? 'dissolve' }
}
export function setTransition(p: Project, id: string, kind: Transition) {
  const at = editableVideo(p, id)
  if (at?.clip.dissolve) at.clip.dissolve.kind = kind
}
export function setBlend(p: Project, id: string, blend: BlendMode) {
  const at = editableVideo(p, id)
  if (at) at.clip.blend = blend
}
/** Ripple delete closes the clip's own duration. A lift leaves the gap. */
export function remove(p: Project, id: string, lift = false) {
  const at = editable(p, id)
  if (!at) return
  at.clips.splice(at.index, 1)
  if (!lift) ripple(p, at.track, at.index, -duration(at.clip))
}
export function duplicate(p: Project, id: string) {
  const at = editable(p, id)
  if (!at) return
  const next = copyOf(at.clip)
  ripple(p, at.track, at.index + 1, duration(at.clip))
  next.startUs = freeStart(at.clips, duration(next), clipEnd(at.clip))
  insert(at.clips, next)
  return next.id
}
/** Change the order of clips on one track. The gap in front of each position is kept. */
export function reorder(p: Project, id: string, to: number) {
  const at = editable(p, id)
  if (!at || at.index === to || to < 0 || to >= at.clips.length) return
  const { clips } = at
  const gaps = clips.map((c, i) => c.startUs - (i ? clipEnd(clips[i - 1]!) : 0))
  clips.splice(to, 0, ...clips.splice(at.index, 1))
  let cursor = 0
  clips.forEach((c, i) => {
    c.startUs = cursor + gaps[i]!
    cursor = clipEnd(c)
  })
}
/** Move a clip in time or to another track. Nothing else moves. */
export function relocate(p: Project, id: string, trackId: string, wanted: number) {
  const at = editable(p, id)
  const target = p.sequence.tracks.find((t) => t.id === trackId)
  if (!at || !target || target.locked || target.type !== at.track.type || !Number.isFinite(wanted)) return
  const clips: AnyClip[] = target.clips
  const rest = clips.filter((c) => c.id !== id)
  const startUs = freeStart(rest, duration(at.clip), wanted)
  if (target === at.track && startUs === at.clip.startUs) return
  at.clips.splice(at.index, 1)
  insert(clips, { ...at.clip, startUs })
}
export function setVisual(p: Project, id: string, patch: Partial<Visual>) {
  const at = editableVideo(p, id)
  if (at) Object.assign(at.clip.visual, patch)
}
export function setEffect(p: Project, id: string, effect: Clip['effect']) {
  const at = editableVideo(p, id)
  if (at) at.clip.effect = effect && { ...effect }
}
export function setLook(p: Project, id: string, patch: Partial<Look>) {
  const at = editableVideo(p, id)
  if (at) Object.assign(at.clip.look, patch)
}
export type Tones = Pick<Look, (typeof tones)[number]>
/** Colors of a clip at a timeline time. The first and last points hold outside. */
export function lookAt({ look, colors, startUs }: Clip, t: number): Look {
  if (!colors.length) return look
  const local = t - startUs
  const next = colors.findIndex((c) => c.at > local)
  const a = colors[next < 0 ? colors.length - 1 : Math.max(0, next - 1)]!,
    b = next < 0 ? a : colors[next]!
  const n = b.at > a.at ? clamp((local - a.at) / (b.at - a.at), 0, 1) : 0
  const mixed = { ...look }
  for (const key of tones) mixed[key] = a[key] + (b[key] - a[key]) * n
  return mixed
}
/** The volume or color point on the same frame as a time inside the clip. */
export const pointAt = <P extends { at: number }>(p: Project, points: readonly P[], at: number) =>
  points.find((point) => Math.abs(point.at - at) < frameUs(1, p.canvas.fps) / 2)
/** Changes the color point at a time inside the clip, or adds one. Null removes it. */
export function setColor(p: Project, id: string, at: number, patch: Partial<Tones> | null) {
  const found = editableVideo(p, id)
  if (!found || !Number.isFinite(at)) return
  const { clip } = found,
    current = pointAt(p, clip.colors, at)
  const shown = lookAt(clip, clip.startUs + at)
  if (!patch) {
    // The last point leaves its colors behind.
    if (current && clip.colors.length === 1) for (const key of tones) clip.look[key] = current[key]
    clip.colors = clip.colors.filter((c) => c !== current)
    return
  }
  if (current) Object.assign(current, patch)
  else {
    const point = { ...tonesOf(shown), ...patch, at: Math.round(at) }
    clip.colors = [...clip.colors, point].sort((a, b) => a.at - b.at)
  }
}
/** Removes all color points and sets the colors of the whole clip. */
export function resetLook(p: Project, id: string, look: Look) {
  const at = editableVideo(p, id)
  if (at) Object.assign(at.clip, { look: { ...look }, colors: [] })
}
/** Gives every video clip on unlocked tracks the same look. The clip it comes from keeps its color points. */
export function setAllLooks(p: Project, look: Look, from?: string) {
  for (const track of p.sequence.tracks)
    if (track.type === 'video' && !track.locked)
      for (const clip of track.clips)
        if (clip.id !== from) Object.assign(clip, { look: { ...look }, colors: [] })
}
export function setMotion(p: Project, id: string, motion: Motion) {
  const at = editable(p, id)
  if (at && 'motion' in at.clip) at.clip.motion = structuredClone(motion)
}
const near = (p: Project, key: Key, at: number) => Math.abs(key.at - at) < frameUs(1, p.canvas.fps) / 2
/** The keyframe on the same frame as a time inside the clip. */
export const keyAt = (p: Project, clip: Clip | TitleClip, at: number) =>
  clip.motion && 'keys' in clip.motion ? clip.motion.keys.find((k) => near(p, k, at)) : undefined
/**
 * Changes the keyframe at a time inside the clip, or adds one that keeps the picture as it is there apart
 * from the patch. Steady movement turns into keyframes at its first and last frame.
 */
export function setKey(p: Project, id: string, at: number, patch: Partial<Omit<Key, 'at'>> = {}) {
  const found = editable(p, id)
  if (!found || !('motion' in found.clip) || !Number.isFinite(at)) return
  const { clip } = found
  const time = Math.round(at)
  const pose = (local: number) => poseAt(clip, clip.startUs + local)
  let keys: Key[] = []
  if (clip.motion && 'keys' in clip.motion) keys = clip.motion.keys.map((k) => ({ ...k }))
  else if (clip.motion) {
    const last = duration(clip) - frameUs(1, p.canvas.fps)
    keys = [0, ...(last > 0 ? [last] : [])].map((n) => ({ ...pose(n), at: n, ease: 'linear' }))
  }
  const key = keys.find((k) => near(p, k, time))
  if (key) Object.assign(key, patch)
  else {
    const before = keys.findLast((k) => k.at < time)
    keys.push({ ...pose(time), at: time, ease: before?.ease ?? 'smooth', ...patch })
  }
  clip.motion = { keys: keys.sort((a, b) => a.at - b.at) }
}
/** The nearest whole frame inside a clip that keeps a point between its neighbours. */
export function placeFor(
  p: Project,
  clip: AnyClip,
  points: readonly { at: number }[],
  index: number,
  at: number,
) {
  const { fps } = p.canvas
  const frame = frameUs(1, fps)
  const low = Math.max(0, (points[index - 1]?.at ?? -Infinity) + frame),
    high = Math.min(duration(clip) - frame, (points[index + 1]?.at ?? Infinity) - frame)
  // Too little room between the neighbours.
  if (low > high) return points[index]!.at
  const start = clip.startUs
  return clamp(frameUs(Math.round(((start + at) * fps) / US), fps) - start, Math.ceil(low), Math.floor(high))
}
/** Moves one keyframe in time and changes its values. It never passes another keyframe. */
export function moveKey(p: Project, id: string, index: number, at: number, patch: Partial<State>) {
  const found = editable(p, id)
  if (!found || !('motion' in found.clip) || !Number.isFinite(at)) return
  const { clip } = found
  const keys = clip.motion && 'keys' in clip.motion ? clip.motion.keys : []
  if (keys[index]) Object.assign(keys[index], patch, { at: placeFor(p, clip, keys, index, at) })
}
/** Moves one volume point in the same way. */
export function moveLevel(p: Project, id: string, index: number, at: number, gain: number) {
  const found = editable(p, id)
  if (!found || !('levels' in found.clip) || !Number.isFinite(at)) return
  const { clip } = found,
    level = clip.levels[index]
  if (level) Object.assign(level, { at: placeFor(p, clip, clip.levels, index, at), gain: clamp(gain, 0, 2) })
}
/** Removes one keyframe. Movement ends with the last one. */
export function removeKey(p: Project, id: string, at: number) {
  const found = editable(p, id)
  if (!found || !('motion' in found.clip) || !found.clip.motion || !('keys' in found.clip.motion)) return
  const keys = found.clip.motion.keys.filter((k) => !near(p, k, at))
  found.clip.motion = keys.length ? { keys } : null
}
export function setMask(p: Project, id: string, mask: Mask | null) {
  const at = editableVideo(p, id)
  if (at) at.clip.mask = mask && { ...mask }
}
export function setLevels(p: Project, id: string, levels: readonly Level[]) {
  const at = editable(p, id)
  if (at && 'levels' in at.clip) at.clip.levels = levels.map((l) => ({ ...l }))
}
/** Sets the volume at a time inside a clip. The volume changes evenly from one point to the next. */
export function setLevel(p: Project, id: string, at: number, gain: number | null) {
  const found = editable(p, id)
  if (!found || !('levels' in found.clip) || !Number.isFinite(at)) return
  const { clip } = found,
    current = pointAt(p, clip.levels, at)
  if (gain === null) clip.levels = clip.levels.filter((l) => l !== current)
  else if (current) current.gain = clamp(gain, 0, 2)
  else
    clip.levels = [...clip.levels, { at: Math.round(at), gain: clamp(gain, 0, 2) }].sort(
      (a, b) => a.at - b.at,
    )
}
export function setClear(p: Project, id: string, clear: boolean) {
  const at = editable(p, id)
  if (at && 'clear' in at.clip) at.clip.clear = clear
}
function replaceable(p: Project, id: string) {
  const at = editable(p, id)
  if (!at || !('assetId' in at.clip)) throw Error('Unlock the track of this clip first.')
  return { ...at, clip: at.clip }
}
/** Plays a reversed copy. Its start is the source time at which the copy was started from the end. */
export function replaceReversed(p: Project, id: string, asset: Asset, end: number) {
  const { clip } = replaceable(p, id)
  p.assets.push(asset)
  const [inUs, outUs] = [end - clip.outUs, end - clip.inUs]
  if (outUs > asset.duration) throw Error('The new clip is too short.')
  Object.assign(clip, { assetId: asset.id, inUs, outUs })
}
/** Plays a copy with changing speed, which has another length. Later video clips close up or make room. */
export function replaceRamped(
  p: Project,
  id: string,
  asset: Asset,
  lengthUs: number,
  recipe?: Omit<Ramp, 'usedUs'>,
) {
  const { clip, track, index, clips } = replaceable(p, id)
  const before = duration(clip),
    wanted = lengthUs / clip.speed
  const { fps } = p.canvas
  const fitting = (frames: number) => frameUs(Math.max(1, frames), fps)
  const nearest = fitting(Math.round((wanted * fps) / US))
  // Sound alone ends exactly with its last sample.
  const after =
    Math.round(nearest * clip.speed) > asset.duration ? fitting(Math.floor((wanted * fps) / US)) : nearest
  if (track.type === 'audio' && clip.startUs + after > (clips[index + 1]?.startUs ?? Infinity))
    throw Error('The clip would run into the next one. Move that clip first.')
  const outUs = Math.round(after * clip.speed)
  if (outUs > asset.duration) throw Error('The new clip is too short.')
  if (recipe && (asset.kind === 'audio' || asset.kind === 'video'))
    p.assets.push({ ...asset, ramp: { ...recipe, usedUs: outUs } })
  else p.assets.push(asset)
  const scale = after / before
  scaleTimes(clip, scale)
  Object.assign(clip, { assetId: asset.id, inUs: 0, outUs, durationUs: after })
  ripple(p, track, index + 1, after - before)
}
/** Cuts a clip and shows a still copy of the frame between both parts. */
export function insertFreeze(p: Project, id: string, offset: number, asset: Asset, us: number) {
  const at = editableVideo(p, id)
  if (!at) throw Error('Unlock the track of this clip first.')
  const { clip, track } = at
  const pose = poseAt(clip, clip.startUs + offset),
    look = { ...lookAt(clip, clip.startUs + offset) }
  const still = {
    ...(copyOf(clip) as Clip),
    ...normalPace(us),
    look,
    colors: [],
    assetId: asset.id,
    startUs: clip.startUs + offset,
    inUs: 0,
    outUs: us,
    motion: clip.motion && { keys: [{ ...pose, at: 0, ease: 'smooth' as const }] },
  }
  p.assets.push(asset)
  const index = offset > 0 && split(p, id, offset) ? at.index + 1 : at.index
  track.clips.splice(index, 0, still)
  ripple(p, track, index + 1, us)
  return still.id
}
/** Plays a changed copy in place of the source of one clip. The copy starts at a source time of the original. */
export function replaceSource(p: Project, id: string, asset: Asset, from: number) {
  const { clip } = replaceable(p, id)
  p.assets.push(asset)
  if (clip.outUs - from > asset.duration) throw Error('The new clip is too short.')
  clip.assetId = asset.id
  clip.inUs -= from
  clip.outUs -= from
}
/** Moves a title along a path with keyframes. Values are fractions of the canvas from the first point. */
export function followPath(p: Project, id: string, path: readonly { t: number; x: number; y: number }[]) {
  const at = editableTitle(p, id)
  if (!at || !path.length) return
  const every = Math.ceil(path.length / 900)
  const keys = path
    .filter((_, i) => i % every === 0 || i === path.length - 1)
    .map(({ t, x, y }) => ({ ...still, x, y, at: t - at.clip.startUs, ease: 'linear' as const }))
  at.clip.motion = { keys }
}
export type Range = { from: number; to: number }
/**
 * Removes time ranges from the whole sequence. Audio on other tracks than the given one is music or
 * atmosphere: it keeps playing and is not cut. Titles get shorter instead of being cut in two.
 */
export function cutRanges(p: Project, trackId: string | null, ranges: readonly Range[]) {
  const affected = p.sequence.tracks.filter((t) => t.type !== 'audio' || !trackId || t.id === trackId)
  const locked = affected.find((t) => t.locked && t.clips.length)
  if (locked) throw Error('Unlock ' + locked.name + ' first, so that everything stays together.')
  const { fps } = p.canvas
  const cuts = ranges
    .map(({ from, to }) => ({
      from: frameUs(Math.ceil((from * fps) / US - 0.01), fps),
      to: frameUs(Math.floor((to * fps) / US + 0.01), fps),
    }))
    .filter((r) => r.to > r.from)
    .sort((a, b) => a.from - b.from)
  const removed = (t: number) => cuts.reduce((sum, r) => sum + Math.max(0, Math.min(t, r.to) - r.from), 0)
  for (const track of affected) {
    if (track.type === 'title') {
      track.clips = track.clips.flatMap((clip) => {
        const start = clip.startUs - removed(clip.startUs),
          end = clipEnd(clip) - removed(clipEnd(clip))
        // Movement that starts inside a removed part continues where the title now starts.
        const covered = cuts.find((r) => r.from <= clip.startUs && r.to > clip.startUs)
        if (covered) shiftKeys(clip, covered.to - clip.startUs)
        return end > start ? [{ ...clip, startUs: start, durationUs: end - start }] : []
      })
      continue
    }
    for (const { from, to } of cuts)
      for (const edge of [from, to]) {
        const clip = track.clips.find((c) => c.startUs < edge && clipEnd(c) > edge)
        if (clip) split(p, clip.id, edge - clip.startUs)
      }
    const kept = (c: Clip | AudioClip) => !cuts.some((r) => c.startUs >= r.from && clipEnd(c) <= r.to)
    if (track.type === 'video') track.clips = track.clips.filter(kept)
    else track.clips = track.clips.filter(kept)
    for (const clip of track.clips) clip.startUs -= removed(clip.startUs)
  }
  return cuts.reduce((sum, r) => sum + r.to - r.from, 0)
}
const [duckDown, duckUp] = [300_000, 600_000]
/** Lowers the clips of a music track while somebody speaks. It replaces the volume points of the track. */
export function duck(p: Project, trackId: string, speech: readonly Range[], depth: number) {
  const track = p.sequence.tracks.find((t) => t.id === trackId)
  if (track?.type !== 'audio' || track.locked) return
  const joined: Range[] = []
  for (const r of [...speech].sort((a, b) => a.from - b.from)) {
    const last = joined.at(-1)
    // Music that comes back for a moment only distracts.
    if (last && r.from - last.to < 1.5 * US) last.to = Math.max(last.to, r.to)
    else joined.push({ ...r })
  }
  for (const clip of track.clips) {
    const local = (t: number) => Math.round(t - clip.startUs)
    clip.levels = joined
      .filter((r) => r.to + duckUp > clip.startUs && r.from - duckDown < clipEnd(clip))
      .flatMap((r) => [
        { at: local(r.from) - duckDown, gain: 1 },
        { at: local(r.from), gain: depth },
        { at: local(r.to), gain: depth },
        { at: local(r.to) + duckUp, gain: 1 },
      ])
  }
}
/** Place time-ordered captions on whole frames. Simultaneous speakers need separate title tracks. */
export function addCaptions(
  p: Project,
  list: readonly { text: string; startUs: number; endUs: number }[],
  title: Title,
  name = 'Subtitles',
) {
  const { fps } = p.canvas
  const rows: TitleClip[][] = []
  const existing = p.sequence.tracks.reduce((sum, track) => sum + track.clips.length, 0)
  if (existing + list.length > maxClips) throw Error('A project can contain up to 20,000 clips.')
  const available = maxTracks - p.sequence.tracks.filter((t) => t.type === 'title').length
  const frame = (us: number) => Math.round((us * fps) / US)
  for (const { text, startUs, endUs } of list) {
    const first = Math.min(frame(startUs), frame(maxTime) - 1)
    const from = frameUs(first, fps)
    const to = frameUs(Math.max(first + 1, frame(endUs)), fps)
    let row = rows.find((clips) => clipEnd(clips.at(-1)!) <= from)
    if (!row) {
      if (rows.length >= available)
        throw Error('Not enough free title tracks for these subtitles. Remove a title track and try again.')
      row = []
      rows.push(row)
    }
    row.push({
      id: uid(),
      startUs: from,
      durationUs: to - from,
      title: { ...title, text },
      motion: null,
    })
  }
  if (!rows.length) throw Error('No subtitles found.')
  // Leave room for two lines of text per row, even on a short canvas.
  const size = Math.min(title.size, 0.8 / (2.7 * rows.length))
  rows.forEach((clips, i) => {
    const track = newTitleTrack(name.slice(0, 250) + (i ? ' ' + (i + 1) : ''))
    for (const clip of clips) {
      clip.title.size = size
      clip.title.y = title.y - i * 2.7 * size
    }
    track.clips = clips
    p.sequence.tracks.push(track)
  })
  return rows[0]![0]!.id
}
/** Gives every title on the same track the look, place and animation of one title. */
export function styleTrack(p: Project, id: string) {
  const at = editableTitle(p, id)
  if (!at) return
  const { text: _, ...style } = at.clip.title
  const track = p.sequence.tracks.find((t) => t.type === 'title' && t.clips.some((c) => c.id === id))
  if (track?.type === 'title')
    for (const clip of track.clips)
      clip.title = { ...style, enter: { ...style.enter }, exit: { ...style.exit }, text: clip.title.text }
}
const titleUs = 4 * US
/** The requested track when it is usable, else the first unlocked one, else a new one. */
function openClips(p: Project, type: 'title' | 'audio', trackId?: string): AnyClip[] {
  const open = () => p.sequence.tracks.filter((t) => t.type === type && !t.locked)
  if (!open().length) addTrack(p, type)
  // The first audio track is the last one in the list.
  const tracks = type === 'audio' ? open().reverse() : open()
  return (tracks.find((t) => t.id === trackId) ?? tracks[0]!).clips
}
/** Adds a title in the free space nearest to the requested time, creating a title track when needed. */
export function addTitle(
  p: Project,
  wanted: number,
  trackId?: string,
  { durationUs = titleUs, ...style }: Partial<Title> & { durationUs?: number } = {},
) {
  const clips = openClips(p, 'title', trackId)
  const startUs = freeStart(clips, durationUs, wanted)
  const clip: TitleClip = { id: uid(), startUs, durationUs, title: { ...newTitle(), ...style }, motion: null }
  insert(clips, clip)
  return clip.id
}
// A sound cue belongs exactly at the playhead. Use another track instead of shifting its timing.
export function addSound(p: Project, assetId: string, at: number) {
  const asset = p.assets.find((a) => a.id === assetId)
  if (asset?.kind !== 'audio') throw Error('Missing sound')
  const track = p.sequence.tracks.find(
    (t) => t.type === 'audio' && !t.locked && !t.muted && freeStart(t.clips, asset.duration, at) === at,
  )
  if (!track) addTrack(p, 'audio')
  return addAudio(p, assetId, at, (track ?? p.sequence.tracks[0]!).id)
}
/** Adds an audio file in the free space nearest to the requested time, creating a track when needed. */
export function addAudio(p: Project, assetId: string, wanted: number, trackId?: string) {
  const asset = p.assets.find((a) => a.id === assetId)
  if (asset?.kind !== 'audio') throw Error('Missing media')
  const clips = openClips(p, 'audio', trackId)
  const startUs = freeStart(clips, asset.duration, wanted)
  const clip: AudioClip = {
    id: uid(),
    assetId,
    startUs,
    inUs: 0,
    outUs: asset.duration,
    ...normalPace(asset.duration),
    fadeInUs: 0,
    fadeOutUs: 0,
  }
  insert(clips, clip)
  return clip.id
}
/**
 * Plays the same part of the source faster or slower. Later video clips on the track close up or make room.
 * Keyframes stay on the same picture.
 */
export function setSpeed(p: Project, id: string, wanted: number) {
  const at = editable(p, id)
  if (!at || !('assetId' in at.clip) || !Number.isFinite(wanted)) return
  const { track, index, clip, clips } = at
  const speed = clamp(wanted, minSpeed, maxSpeed),
    before = duration(clip),
    after = Math.max(1, Math.round((clip.outUs - clip.inUs) / speed))
  // Audio keeps its place on the timeline, so nothing makes room for it.
  if (track.type === 'audio' && clip.startUs + after > (clips[index + 1]?.startUs ?? Infinity))
    throw Error('At this speed the clip would run into the next one. Move that clip first.')
  const scale = clip.speed / speed
  scaleTimes(clip, scale)
  clip.speed = speed
  clip.durationUs = after
  ripple(p, track, index + 1, after - before)
}
export function setGain(p: Project, id: string, gain: number) {
  const at = editable(p, id)
  if (at && 'gain' in at.clip) at.clip.gain = clamp(gain, 0, 2)
}
export function setFades(p: Project, id: string, patch: Partial<Pick<AudioClip, 'fadeInUs' | 'fadeOutUs'>>) {
  const at = editable(p, id)
  if (at && 'fadeInUs' in at.clip) Object.assign(at.clip, patch)
}
export function setTitle(p: Project, id: string, patch: Partial<Title>) {
  const at = editableTitle(p, id)
  if (at) Object.assign(at.clip.title, patch)
}
/**
 * Moves one edge of a title or audio clip in timeline time. The rest of the clip keeps its place. It stops
 * at its neighbours and at the ends of its source, and keeps at least one frame.
 */
export function moveEdge(p: Project, id: string, edge: 'start' | 'end', wanted: number) {
  const at = editable(p, id)
  if (!at || 'visual' in at.clip || !Number.isFinite(wanted)) return
  const { clips, index, clip } = at
  const end = clipEnd(clip),
    gap = Math.min(duration(clip), frameUs(1, p.canvas.fps)),
    previous = clips[index - 1],
    source = 'assetId' in clip ? p.assets.find((a) => a.id === clip.assetId)!.duration : Infinity
  if (edge === 'start') {
    const earliest = 'assetId' in clip ? clip.startUs - spareHead(clip) : 0
    const start = clamp(Math.round(wanted), Math.max(earliest, previous ? clipEnd(previous) : 0), end - gap)
    if ('assetId' in clip) clip.inUs = clamp(sourceAt(clip, start), 0, clip.outUs - 1)
    clip.durationUs = end - start
    shiftKeys(clip, start - clip.startUs)
    clip.startUs = start
  } else {
    const latest = 'assetId' in clip ? end + spareTail(clip, source) : Infinity
    const limit = Math.min(clips[index + 1]?.startUs ?? Infinity, latest)
    const length = clamp(Math.round(wanted), clip.startUs + gap, limit) - clip.startUs
    if ('assetId' in clip) clip.outUs = clamp(sourceAt(clip, clip.startUs + length), clip.inUs + 1, source)
    clip.durationUs = length
  }
}
/** Titles go on top, new video goes above other video, and new audio goes below other audio. */
export function addTrack(p: Project, type: Track['type'] = 'video') {
  const { tracks } = p.sequence
  const same = tracks.filter((t) => t.type === type)
  if (same.length >= maxTracks)
    throw Error('A sequence can have up to ' + maxTracks + ' ' + type + ' tracks. Unlock or remove one.')
  const prefix = { video: 'Video ', title: 'Titles ', audio: 'Audio ' }[type]
  let n = same.length + 1
  while (tracks.some((t) => t.name === prefix + n)) n++
  if (type === 'title') tracks.push(newTitleTrack(prefix + n))
  else if (type === 'audio') tracks.unshift(newAudioTrack(prefix + n))
  else tracks.splice(tracks.findLastIndex((t) => t.type === 'video') + 1, 0, newTrack(prefix + n))
}
/** The last video track stays. */
export function removeTrack(p: Project, id: string) {
  const { tracks } = p.sequence
  const index = tracks.findIndex((t) => t.id === id),
    track = tracks[index]
  if (!track || track.locked) return
  if (track.type === 'video' && tracks.filter((t) => t.type === 'video').length === 1) return
  tracks.splice(index, 1)
}
export function setTrack(
  p: Project,
  id: string,
  patch: Partial<Pick<VideoTrack, 'visible' | 'locked' | 'muted' | 'solo' | 'gain'>>,
) {
  const track = p.sequence.tracks.find((t) => t.id === id)
  if (track) Object.assign(track, patch)
}
