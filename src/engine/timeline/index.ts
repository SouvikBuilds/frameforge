import type { Clip, Project, Track, Visual } from '../../types/project'
import { maxTracks, newTrack, newVisual, uid } from '../../types/project'

export const US = 1_000_000
export const frameUs = (frame: number, fps: number) => Math.round((frame * US) / fps)
export const frameAt = (time: number, fps: number) => Math.floor(((time + 0.5) * fps) / US)
// A rounded microsecond can fall just before the original rational packet timestamp.
// Bias only the source lookup, never the presentation timestamps or edit bounds.
export function sampleTime(sourceUs: number, outUs: number, firstUs: number) {
  return (Math.min(sourceUs + 1, outUs - 0.5) + firstUs) / US
}
export const duration = (c: Clip) => c.outUs - c.inUs
export const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(n, max))
export function timecode(t: number, fps: number) {
  const f = frameAt(Math.max(0, t), fps)
  return [Math.floor(f / (fps * 3600)), Math.floor(f / (fps * 60)) % 60, Math.floor(f / fps) % 60, f % fps]
    .map((n) => String(n).padStart(2, '0'))
    .join(':')
}
export const clipEnd = (c: Clip) => c.startUs + duration(c)
type Assets = Map<string, Project['assets'][number]>
function compileTrack(track: Track, trackIndex: number, assets: Assets, soloed: boolean) {
  const spans = track.clips.map((clip, index) => {
    const asset = assets.get(clip.assetId)
    if (!asset) throw Error('Unknown source')
    return { start: clip.startUs, end: clipEnd(clip), index, trackIndex, trackId: track.id, asset, clip }
  })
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
  function evaluate(t: number) {
    const span = spans[locate(t)]
    if (!span || t < span.start) return null
    return { ...span, sourceUs: span.clip.inUs + t - span.start }
  }
  return {
    track,
    spans,
    locate,
    evaluate,
    visible: track.visible,
    // Mute always wins. A solo on any track silences the tracks without one.
    audible: !track.muted && (!soloed || track.solo),
    end: spans.at(-1)?.end ?? 0,
  }
}
export function compile(p: Project) {
  const assets = new Map(p.assets.map((a) => [a.id, a]))
  const { tracks } = p.sequence
  const soloed = tracks.some((t) => t.solo)
  const lanes = tracks.map((track, i) => compileTrack(track, i, assets, soloed))
  const spans = lanes.flatMap((lane) => lane.spans)
  // Hidden and muted tracks still hold their time.
  const total = lanes.reduce((end, lane) => Math.max(end, lane.end), 0)
  /** Visible clips at t, from the bottom layer to the top layer. */
  function layers(t: number) {
    return lanes.flatMap((lane) => (lane.visible ? (lane.evaluate(t) ?? []) : []))
  }
  /** Topmost visible clip at t. */
  const evaluate = (t: number) => layers(t).at(-1) ?? null
  const sound = lanes.some((lane) => lane.audible && lane.spans.some((s) => s.asset.audio))
  return { lanes, spans, total, layers, evaluate, sound }
}
export type Timeline = ReturnType<typeof compile>
export type Lane = Timeline['lanes'][number]
export type Span = Timeline['spans'][number]
export type Layer = Span & { sourceUs: number }

/**
 * Same-track collision policy. A clip lands in the free gap nearest to the requested start, so an
 * existing clip is never overwritten or pushed. Ties resolve to the earlier position.
 */
export function freeStart(clips: readonly Clip[], length: number, wanted: number) {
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

function find(p: Project, id: string) {
  for (const track of p.sequence.tracks) {
    const index = track.clips.findIndex((c) => c.id === id)
    if (index >= 0) return { track, index, clip: track.clips[index]! }
  }
}
// Every command that alters clips goes through this check, including commands from shortcuts.
function editable(p: Project, id: string) {
  const at = find(p, id)
  return at && !at.track.locked ? at : undefined
}
function ripple(track: Track, from: number, delta: number) {
  for (const c of track.clips.slice(from)) c.startUs += delta
}
function insert(track: Track, clip: Clip) {
  const index = track.clips.findIndex((c) => c.startUs > clip.startUs)
  track.clips.splice(index < 0 ? track.clips.length : index, 0, clip)
}
/** Add an asset at the end of a track, or in the free gap nearest to a requested time. */
export function append(p: Project, assetId: string, trackId?: string, at?: number) {
  const { tracks } = p.sequence
  const asset = p.assets.find((a) => a.id === assetId)
  if (!asset) throw Error('Missing media')
  const track = trackId ? tracks.find((t) => t.id === trackId) : tracks.find((t) => !t.locked)
  if (!track || track.locked) throw Error('Unlock a video track before adding clips.')
  const first = tracks.every((t) => !t.clips.length)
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
  insert(track, clip)
  return clip.id
}
export function split(p: Project, id: string, offset: number) {
  const at = editable(p, id)
  if (!at || offset <= 0 || offset >= duration(at.clip) || !Number.isInteger(offset)) return
  const { track, index, clip } = at
  const next = {
    ...clip,
    id: uid(),
    startUs: clip.startUs + offset,
    inUs: clip.inUs + offset,
    visual: { ...clip.visual, crop: { ...clip.visual.crop } },
  }
  clip.outUs = next.inUs
  track.clips.splice(index + 1, 0, next)
  return next.id
}
/** Trims ripple later clips on the same track. Other tracks stay in place. */
export function trim(p: Project, id: string, edge: 'inUs' | 'outUs', time: number) {
  const at = editable(p, id)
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
  at.track.clips.splice(at.index, 1)
  if (!lift) ripple(at.track, at.index, -duration(at.clip))
}
export function duplicate(p: Project, id: string) {
  const at = editable(p, id)
  if (!at) return
  const { track, index, clip } = at
  const next = {
    ...clip,
    id: uid(),
    startUs: clipEnd(clip),
    visual: { ...clip.visual, crop: { ...clip.visual.crop } },
  }
  ripple(track, index + 1, duration(clip))
  track.clips.splice(index + 1, 0, next)
  return next.id
}
/** Change the order of clips on one track. The gap in front of each position is kept. */
export function reorder(p: Project, id: string, to: number) {
  const at = editable(p, id)
  if (!at || at.index === to || to < 0 || to >= at.track.clips.length) return
  const { clips } = at.track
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
  if (!at || !target || target.locked || !Number.isFinite(wanted)) return
  const rest = target.clips.filter((c) => c.id !== id)
  const startUs = freeStart(rest, duration(at.clip), wanted)
  if (target === at.track && startUs === at.clip.startUs) return
  at.track.clips.splice(at.index, 1)
  insert(target, { ...at.clip, startUs })
}
export function setVisual(p: Project, id: string, patch: Partial<Visual>) {
  const at = editable(p, id)
  if (at) Object.assign(at.clip.visual, patch)
}
export function addTrack(p: Project) {
  const { tracks } = p.sequence
  if (tracks.length >= maxTracks) throw Error('A sequence can have up to ' + maxTracks + ' video tracks.')
  let n = tracks.length + 1
  while (tracks.some((t) => t.name === 'Video ' + n)) n++
  tracks.push(newTrack('Video ' + n))
}
export function removeTrack(p: Project, id: string) {
  const { tracks } = p.sequence
  const index = tracks.findIndex((t) => t.id === id)
  if (index < 0 || tracks.length === 1 || tracks[index]!.locked) return
  tracks.splice(index, 1)
}
export function setTrack(
  p: Project,
  id: string,
  patch: Partial<Pick<Track, 'visible' | 'locked' | 'muted' | 'solo' | 'gain'>>,
) {
  const track = p.sequence.tracks.find((t) => t.id === id)
  if (track) Object.assign(track, patch)
}
