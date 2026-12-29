import type {
  Asset,
  AudioClip,
  AudioTrack,
  Clip,
  Project,
  Title,
  TitleClip,
  TitleTrack,
  Track,
  VideoTrack,
  Visual,
} from '../../types/project'
import {
  maxTracks,
  newAudioTrack,
  newTitle,
  newTitleTrack,
  newTrack,
  newVisual,
  uid,
} from '../../types/project'

export const US = 1_000_000
export const frameUs = (frame: number, fps: number) => Math.round((frame * US) / fps)
export const frameAt = (time: number, fps: number) => Math.floor(((time + 0.5) * fps) / US)
// A rounded microsecond can fall just before the original rational packet timestamp.
// Bias only the source lookup, never the presentation timestamps or edit bounds.
export function sampleTime(sourceUs: number, outUs: number, firstUs: number) {
  return (Math.min(sourceUs + 1, outUs - 0.5) + firstUs) / US
}
export type AnyClip = Clip | AudioClip | TitleClip
export const duration = (c: AnyClip) => ('assetId' in c ? c.outUs - c.inUs : c.durationUs)
export const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(n, max))
export function timecode(t: number, fps: number) {
  const f = frameAt(Math.max(0, t), fps)
  return [Math.floor(f / (fps * 3600)), Math.floor(f / (fps * 60)) % 60, Math.floor(f / fps) % 60, f % fps]
    .map((n) => String(n).padStart(2, '0'))
    .join(':')
}
export const clipEnd = (c: AnyClip) => c.startUs + duration(c)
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
function compileVideo(track: VideoTrack, trackIndex: number, assets: Assets, soloed: boolean) {
  const lane = indexSpans(
    track.clips.map((clip, index) => {
      const asset = assets.get(clip.assetId)
      if (asset?.kind !== 'video') throw Error('Unknown source')
      const start = clip.startUs
      return {
        kind: 'media' as const,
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
    return span && { ...span, sourceUs: span.clip.inUs + t - span.start }
  }
  return {
    ...lane,
    type: 'video' as const,
    track,
    evaluate,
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
    return span && { ...span, sourceUs: span.clip.inUs + t - span.start }
  }
  return {
    ...lane,
    type: 'audio' as const,
    track,
    evaluate,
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
      const at = lane.type !== 'audio' && lane.visible && lane.evaluate(t)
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
export type Layer = MediaLayer | TitleLayer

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
// Titles and audio are timed to the picture, so an edit to one never shifts the others.
function ripple(track: Track, from: number, delta: number) {
  if (track.type !== 'video') return
  for (const c of track.clips.slice(from)) c.startUs += delta
}
function insert(clips: AnyClip[], clip: AnyClip) {
  const index = clips.findIndex((c) => c.startUs > clip.startUs)
  clips.splice(index < 0 ? clips.length : index, 0, clip)
}
const copyOf = (clip: AnyClip): AnyClip =>
  'fadeInUs' in clip
    ? { ...clip, id: uid() }
    : 'assetId' in clip
      ? { ...clip, id: uid(), visual: { ...clip.visual, crop: { ...clip.visual.crop } } }
      : {
          ...clip,
          id: uid(),
          title: { ...clip.title, enter: { ...clip.title.enter }, exit: { ...clip.title.exit } },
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
    const ratio = Math.min(1, 1920 / Math.max(asset.width, asset.height))
    p.canvas.width = Math.max(2, Math.round((asset.width * ratio) / 2) * 2)
    p.canvas.height = Math.max(2, Math.round((asset.height * ratio) / 2) * 2)
    p.canvas.fps = clamp(Math.round(asset.fps) || 30, 1, 60)
  }
  const last = track.clips.at(-1)
  let startUs = last ? clipEnd(last) : 0
  if (at !== undefined && !first) startUs = freeStart(track.clips, asset.duration, at)
  const clip = { id: uid(), assetId, startUs, inUs: 0, outUs: asset.duration, visual: newVisual() }
  insert(track.clips, clip)
  return clip.id
}
export function split(p: Project, id: string, offset: number) {
  const at = editable(p, id)
  if (!at || offset <= 0 || offset >= duration(at.clip) || !Number.isInteger(offset)) return
  const { clips, index, clip } = at
  const next = copyOf(clip)
  next.startUs = clip.startUs + offset
  if ('assetId' in clip && 'assetId' in next) clip.outUs = next.inUs = clip.inUs + offset
  else if ('title' in clip && 'title' in next) {
    next.durationUs = clip.durationUs - offset
    clip.durationUs = offset
    // The text stays on screen across the cut.
    clip.title.exit.type = next.title.enter.type = 'none'
  }
  // The sound continues across the cut.
  if ('fadeInUs' in clip && 'fadeInUs' in next) clip.fadeOutUs = next.fadeInUs = 0
  clips.splice(index + 1, 0, next)
  return next.id
}
/** Trims ripple later clips on the same track. Other tracks stay in place. */
export function trim(p: Project, id: string, edge: 'inUs' | 'outUs', time: number) {
  const at = editableVideo(p, id)
  if (!at || !Number.isFinite(time)) return
  const { track, index, clip } = at
  const asset = p.assets.find((a) => a.id === clip.assetId)!
  const before = duration(clip)
  const gap = Math.min(before, frameUs(1, p.canvas.fps))
  clip[edge] =
    edge === 'inUs'
      ? clamp(Math.round(time), 0, clip.outUs - gap)
      : clamp(Math.round(time), clip.inUs + gap, asset.duration)
  ripple(track, index + 1, duration(clip) - before)
}
/** Ripple delete closes the clip's own duration. A lift leaves the gap. */
export function remove(p: Project, id: string, lift = false) {
  const at = editable(p, id)
  if (!at) return
  at.clips.splice(at.index, 1)
  if (!lift) ripple(at.track, at.index, -duration(at.clip))
}
export function duplicate(p: Project, id: string) {
  const at = editable(p, id)
  if (!at) return
  const next = copyOf(at.clip)
  ripple(at.track, at.index + 1, duration(at.clip))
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
export function addTitle(p: Project, wanted: number, trackId?: string) {
  const clips = openClips(p, 'title', trackId)
  const startUs = freeStart(clips, titleUs, wanted)
  const clip: TitleClip = { id: uid(), startUs, durationUs: titleUs, title: newTitle() }
  insert(clips, clip)
  return clip.id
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
    fadeInUs: 0,
    fadeOutUs: 0,
  }
  insert(clips, clip)
  return clip.id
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
    const earliest = 'assetId' in clip ? clip.startUs - clip.inUs : 0
    const start = clamp(Math.round(wanted), Math.max(earliest, previous ? clipEnd(previous) : 0), end - gap)
    if ('assetId' in clip) clip.inUs += start - clip.startUs
    else clip.durationUs = end - start
    clip.startUs = start
  } else {
    const latest = 'assetId' in clip ? clip.startUs + source - clip.inUs : Infinity
    const limit = Math.min(clips[index + 1]?.startUs ?? Infinity, latest)
    const length = clamp(Math.round(wanted), clip.startUs + gap, limit) - clip.startUs
    if ('assetId' in clip) clip.outUs = clip.inUs + length
    else clip.durationUs = length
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
