import { create } from 'zustand'
import { edit, history, travel, type Edit, type History } from '../engine/history'
import {
  addAudio,
  addSound,
  addCaptions,
  addTitle as insertTitle,
  cutRanges,
  followPath,
  insertFreeze,
  replaceRamped,
  replaceReversed,
  replaceSource,
  sourceAt,
  setGain,
  setLook,
  append,
  compile,
  duplicate as duplicateClip,
  frameUs,
  hasJoin,
  moveEdge,
  relocate,
  remove,
  reorder,
  setDissolve,
  setTransition,
  split,
  trim,
  US,
  type Range,
  type SourceSpan,
  type Timeline,
} from '../engine/timeline'
import {
  newProject,
  readProject,
  uid,
  type Transition,
  type Asset,
  type AudioAsset,
  type Project,
  type Title,
} from '../types/project'
import { adopt, dropLight, ingest, keepLight, loadSound, media, restoreMedia } from '../engine/media/library'
import { lastProject, outputName, removeOutput, removeStaleOutputs, saveProject } from '../storage/local'
import { loadFonts } from '../engine/media/fonts'
import type { SoundId } from '../config/sounds'
import { isSubtitle, readSubtitles } from '../engine/media/subtitles'
import { captions, captionStyle, type Caption } from '../engine/speech/captions'
import type { Word } from '../engine/speech/pieces'
import { quoteTitle, type Quote } from '../engine/media/quotes'
import { player } from '../engine/playback/player'
import { soundOnly } from '../engine/tools/client'
import { appliedRamp, warp, velocityPreset, type RampCurve } from '../engine/tools/retime'
import type { CopyKind, Task, ToolResult } from '../engine/tools/job'

type Editor = {
  history: History
  timeline: Timeline
  selected: string | null
  busy: string
  notice: string
  status: 'New' | 'Unsaved' | 'Saving' | 'Saved' | 'Save failed'
  volatile: boolean
  /** A task that runs in a dialog. */
  tool: Tool | null
  /** Waits for a click on the preview. Values are fractions of the picture. */
  pick: ((x: number, y: number) => void) | null
}
export type Tool = {
  title: string
  /** Shown before the task starts. Without it the task starts at once. */
  ask?: string
  task: Task
  done: (result: ToolResult) => void | Promise<void>
}
const initial = newProject()
export const useEditor = create<Editor>(() => ({
  history: history(initial),
  timeline: compile(initial),
  selected: null,
  busy: 'Opening editor…',
  notice: '',
  status: 'New',
  volatile: false,
  tool: null,
  pick: null,
}))
export const state = useEditor.getState
const set = useEditor.setState
let timer: number | undefined
const full = (error: unknown) => (error as { name?: unknown } | null)?.name === 'QuotaExceededError'
export const explain = (error: unknown) =>
  full(error)
    ? 'Browser storage is full. Delete old projects in Open project, or free disk space.'
    : error instanceof Error
      ? error.message
      : String(error)
export const notify = (notice: string) => set({ notice })
player.onError = notify
export const select = (selected: string | null) => set({ selected })
export async function save() {
  clearTimeout(timer)
  const project = state().history.project
  set({ status: 'Saving' })
  try {
    await saveProject(project)
    if (project === state().history.project) set({ status: 'Saved' })
    return true
  } catch (error) {
    if (project === state().history.project)
      set({
        status: 'Save failed',
        notice:
          (full(error) ? explain(error) : 'The browser could not save this project.') +
          ' Download the project JSON now and keep your original files.',
      })
    return false
  }
}
function commit(next: History, selected = state().selected, jump?: number) {
  if (next === state().history) return
  const timeline = compile(next.project)
  const focus = timeline.spans.find((s) => s.clip.id === selected)
  set({ history: next, timeline, selected: focus?.clip.id ?? null, status: 'Unsaved' })
  player.load(next.project)
  if (jump !== undefined) player.seek(jump)
  clearTimeout(timer)
  timer = window.setTimeout(save, 450)
}
export function change(command: Edit, merge?: string) {
  try {
    commit(edit(state().history, command, merge))
  } catch (error) {
    notify(explain(error))
  }
}
export const undo = (redo = false) => commit(travel(state().history, redo))
const spanOf = (id: string | null, t = state().timeline) => t.spans.find((s) => s.clip.id === id)
export const selectedSpan = () => spanOf(state().selected)
export type Target = { trackId?: string; at?: number }
/**
 * Adds to the target track, else the selected clip's track, else the first unlocked track of the right
 * type. Video goes to the end of its track and audio goes to the playhead, unless a time is given.
 */
export function addClip(asset: Asset, target: Target = {}) {
  const s = state()
  const usable = (trackId?: string) => {
    const lane = s.timeline.lanes.find((l) => l.track.id === trackId)
    return lane?.type === asset.kind ? lane : undefined
  }
  const near = usable(selectedSpan()?.trackId)
  const trackId = (usable(target.trackId) ?? (near?.track.locked ? undefined : near))?.track.id
  if (asset.kind === 'image') {
    const { width, height } = s.history.project.canvas
    // A quarter of the picture is a good start for a sticker or logo.
    const tall = Math.min(0.5, (0.5 * width) / height / (asset.width / asset.height))
    const graphic = {
      kind: 'image' as const,
      width: (tall * asset.width) / asset.height,
      height: tall,
      assetId: asset.id,
    }
    addTitle({ text: '', graphic }, target)
    return
  }
  if (asset.kind === 'lut') {
    const span = selectedSpan()
    if (span?.kind === 'media') change((p) => setLook(p, span.clip.id, { lut: asset.id }))
    else notify('Select a video clip first, then click the color table to use it.')
    return
  }
  let id = ''
  try {
    const next = edit(s.history, (p) => {
      id =
        asset.kind === 'audio'
          ? addAudio(p, asset.id, target.at ?? player.snapshot().time, trackId)
          : append(p, asset.id, trackId, target.at)
    })
    const span = spanOf(id, compile(next.project))!
    commit(next, id, span.start)
    return span.end
  } catch (error) {
    notify(explain(error))
  }
}
export async function insertSound(sound: SoundId | AudioAsset) {
  if (state().busy) return
  player.pause()
  const at = player.snapshot().time
  set({ busy: 'Adding sound…', notice: '' })
  try {
    const existing = state().history.project.assets.find(
      (a) =>
        a.kind === 'audio' && (typeof sound === 'string' ? a.sfx === sound : a.id === sound.id) && media(a),
    )
    const asset = existing ?? (typeof sound === 'string' ? await loadSound(sound) : null)
    if (!asset) throw Error('Relink this sound before adding it.')
    let id = ''
    const next = edit(state().history, (p) => {
      if (!existing) p.assets.push(asset)
      id = addSound(p, asset.id, at)
    })
    commit(next, id, at)
  } catch (error) {
    notify(explain(error))
  } finally {
    set({ busy: '' })
  }
}
/** Adds a title at the playhead and shows it with its entrance finished. */
export function addTitle(style?: Parameters<typeof insertTitle>[3], target: Target = {}) {
  const near = selectedSpan()
  let id = ''
  try {
    const next = edit(state().history, (p) => {
      id = insertTitle(
        p,
        target.at ?? player.snapshot().time,
        target.trackId ?? (near?.kind === 'title' ? near.trackId : undefined),
        style,
      )
    })
    const { fps } = next.project.canvas
    commit(
      next,
      id,
      frameUs(Math.ceil(((spanOf(id, compile(next.project))!.start + US / 2) * fps) / US), fps),
    )
  } catch (error) {
    notify(explain(error))
  }
}
/** File and speech captions both select the first title and undo in one step. */
function insertSubtitles(cues: readonly Caption[], title: Title, name?: string) {
  let id = ''
  const next = edit(state().history, (p) => {
    id = addCaptions(p, cues, title, name)
  })
  commit(next, id, spanOf(id, compile(next.project))!.start)
}
export function addSubtitles(words: readonly Word[], bengali: boolean) {
  const { width, height } = state().history.project.canvas
  const { title, maxChars } = captionStyle(width / height, bengali)
  try {
    insertSubtitles(captions(words, maxChars), title)
    return true
  } catch (error) {
    notify(explain(error))
    return false
  }
}
/** Removes pauses in one undo step. Returns the removed time. */
export function cutSilence(trackId: string | null, ranges: readonly Range[]) {
  let removed = 0
  try {
    const next = edit(state().history, (p) => {
      removed = cutRanges(p, trackId, ranges)
    })
    commit(next, null, 0)
  } catch (error) {
    notify(explain(error))
  }
  return removed
}
const start = (tool: Tool) => {
  player.pause()
  set({ tool })
}
export const closeTool = () => set({ tool: null })
const copies: Record<CopyKind, { title: string; suffix: string; ask: string }> = {
  background: {
    title: 'Remove background',
    suffix: ' (no background)',
    ask: 'Keeps people and makes everything behind them transparent. It works for people only. The first time, this downloads about 50 MB from Hugging Face and jsDelivr. Your video is not uploaded.',
  },
  steady: {
    title: 'Steady the shot',
    suffix: ' (steady)',
    ask: 'Smooths out camera shake. The picture is enlarged by 12 percent to hide the moving edges.',
  },
  light: {
    title: 'Make a light copy',
    suffix: '',
    ask: 'Makes a small copy of this file for the preview, so large videos play smoothly. Export still uses the original.',
  },
  reverse: {
    title: 'Play backwards',
    suffix: ' (backwards)',
    ask: 'Makes a copy of this clip that plays from its end to its start, with its sound.',
  },
  freeze: {
    title: 'Freeze this frame',
    suffix: ' (still)',
    ask: 'Holds the picture at the playhead for 2 seconds, without sound. Later clips on this track move back. Drag the edge of the still part to make it up to 10 seconds long.',
  },
  ramp: {
    title: 'Gradual speed',
    suffix: ' (gradual speed)',
    ask: 'Render the velocity curve into a new local copy. The original stays in Media. Later video clips on this track move with the new duration. Adjacent transitions may need to be added again.',
  },
  denoise: {
    title: 'Remove noise',
    suffix: ' (less noise)',
    ask: 'Turns down steady noise such as a fan, hiss or hum. It learns the noise from the quietest moments, so it works best on clips with short pauses. It does not remove music, echo or sudden sounds.',
  },
}
const fileOf = (result: Extract<ToolResult, { copy: unknown }>, name: string) => {
  const type = { mp4: 'video/mp4', webm: 'video/webm', wav: 'audio/wav' }[result.extension]
  return new File([result.copy], name + '.' + result.extension, { type, lastModified: Date.now() })
}
/** The part of the file that a copy needs, in source time. */
function copyRange(how: CopyKind, span: SourceSpan, playhead: number) {
  const { clip, asset } = span
  if (how === 'light') return { from: 0, to: asset.duration }
  if (how === 'ramp') return { from: clip.inUs, to: clip.outUs }
  if (how === 'freeze') {
    const from = sourceAt(clip, playhead)
    // A moment later, so rounding never picks the frame before.
    return { from: Math.min(from + 500, asset.duration - 1), to: asset.duration }
  }
  if (how === 'reverse') {
    // Both sides change places, so each needs what the transition on the other side uses.
    const spare = Math.round(Math.max(span.lead, span.tail) * clip.speed)
    return { from: Math.max(0, clip.inUs - spare), to: Math.min(asset.duration, clip.outUs + spare) }
  }
  return { from: span.sourceIn, to: span.sourceOut }
}
/** Makes a changed copy of the selected clip, or a light copy of its file. */
export function copyClip(how: CopyKind, curve?: RampCurve) {
  const span = selectedSpan()
  if (!span || span.kind === 'title') return
  const { clip, asset } = span
  const { fps } = state().history.project.canvas
  const playhead = frameUs(Math.round((player.snapshot().time * fps) / US), fps)
  if (how === 'freeze' && (playhead < span.start || playhead >= span.end)) {
    notify('Move the playhead onto this clip first, to the picture you want to hold.')
    return
  }
  const temp = outputName(uid())
  const whole = how === 'light'
  const existing = how === 'ramp' ? appliedRamp(clip, asset) : undefined
  const source = existing ? state().history.project.assets.find((a) => a.id === existing.sourceId)! : asset
  const { from, to } = existing
    ? { from: existing.fromUs, to: existing.toUs }
    : copyRange(how, span, playhead)
  const velocity = typeof curve === 'object' ? curve : velocityPreset(curve ?? 'up')
  const { title, suffix, ask } = copies[how]
  start({
    title,
    ask,
    task: {
      task: 'copy',
      assetId: source.id,
      from,
      to,
      how,
      curve: how === 'ramp' ? velocity : undefined,
      temp,
    },
    done: async (result) => {
      if (!('copy' in result)) return
      const file = fileOf(result, source.name.replace(/\.[^.]+$/, '') + suffix)
      try {
        if (whole) {
          await keepLight(asset, file)
          player.load(state().history.project)
          set({ notice: '' })
          return
        }
        const made = await adopt(file)
        let id = clip.id
        const next = edit(state().history, (p) => {
          if (how === 'reverse') replaceReversed(p, id, made.asset, to)
          else if (how === 'ramp')
            replaceRamped(p, id, made.asset, warp(velocity, (to - from) / US).total * US, {
              sourceId: source.id,
              fromUs: from,
              toUs: to,
              curve: velocity,
            })
          else if (how === 'freeze')
            id = insertFreeze(p, id, playhead - span.start, made.asset, frameUs(2 * fps, fps))
          else replaceSource(p, id, made.asset, from)
        })
        commit(next, id)
        if (!made.persisted) set({ volatile: true })
      } finally {
        void removeOutput(temp)
      }
    },
  })
}
export async function removeLight(asset: Asset) {
  await dropLight(asset)
  const { project } = state().history
  player.load(project)
  set({ history: { ...state().history } })
}
/** Sets the volume of the selected clip so that its loud parts reach the usual level of speech. */
export function evenOut() {
  const span = selectedSpan()
  if (!span || span.kind === 'title') return
  const { project } = state().history
  start({
    title: 'Set a good volume',
    task: { task: 'sound', project: soundOnly(project, span.trackId), pause: 0.5 },
    done: (result) => {
      if (!('sound' in result)) return
      const part = result.sound.loudness
        .slice(Math.floor(span.start / 20000), Math.ceil(span.end / 20000))
        .toSorted()
      const peak = part[Math.floor(part.length * 0.95)] ?? 0
      const loud = part.filter((v) => v > peak * 0.25)
      const level = Math.sqrt(loud.reduce((sum, v) => sum + v * v, 0) / Math.max(1, loud.length))
      const { gain } = span.clip
      if (level < 1e-4 || !gain) {
        notify('This clip is silent.')
        return
      }
      change((p) => setGain(p, span.clip.id, (gain * 0.1) / level))
      if ((gain * 0.1) / level > 2)
        notify('This clip is very quiet. It is now at the highest volume, 200 percent.')
    },
  })
}
/** Lets the user click something in the video, then moves the selected title with it. */
export function followObject() {
  const span = selectedSpan()
  if (span?.kind !== 'title') return
  const { project } = state().history
  player.pause()
  player.seek(span.start)
  set({
    pick: (x, y) => {
      set({ pick: null })
      start({
        title: 'Follow an object',
        task: { task: 'follow', project, from: span.start, to: span.end, x, y },
        done: (result) => {
          if (!('path' in result)) return
          change((p) => followPath(p, span.clip.id, result.path))
          if (result.lost) {
            const seconds = ((result.path.at(-1)?.t ?? span.start) - span.start) / US
            notify(
              'The object was lost after ' + seconds.toFixed(1) + ' s. The title stays there from then on.',
            )
          }
        },
      })
    },
  })
}
export const stopPicking = () => set({ pick: null })
export function addQuote(quote: Quote) {
  const { width, height } = state().history.project.canvas
  addTitle(quoteTitle(quote, width / height))
}
/** Moves one edge of the selected title or audio clip in timeline time. */
export function trimFree(edge: 'start' | 'end', us: number) {
  const id = state().selected
  if (id) change((p) => moveEdge(p, id, edge, us))
}
/** The clip a split acts on: the selection, else the topmost visible video clip at the playhead. */
export function splitTarget(t: number) {
  const { timeline } = state()
  const span = selectedSpan() ?? timeline.evaluate(t)
  if (!span || t <= span.start || t >= span.end || timeline.lanes[span.trackIndex]!.track.locked) return
  return span
}
export function cut() {
  const t = player.snapshot().time
  const span = splitTarget(t)
  if (!span) return
  let id: string | undefined
  try {
    const next = edit(state().history, (p) => {
      id = split(p, span.clip.id, t - span.start)
    })
    commit(next, id)
  } catch (error) {
    notify(explain(error))
  }
}
export function erase(lift = false) {
  const span = selectedSpan()
  if (!span) return
  const next = edit(state().history, (p) => remove(p, span.clip.id, lift))
  const clips: { id: string }[] = next.project.sequence.tracks[span.trackIndex]!.clips
  commit(next, lift ? null : (clips[Math.min(span.index, clips.length - 1)]?.id ?? null), span.start)
}
export function move(to: number) {
  const span = selectedSpan()
  if (!span) return
  const next = edit(state().history, (p) => reorder(p, span.clip.id, to))
  commit(next, span.clip.id, spanOf(span.clip.id, compile(next.project))?.start)
}
/** Commits a finished drag as one undo step. */
export function moveClip(id: string, trackId: string, startUs: number) {
  try {
    commit(
      edit(state().history, (p) => relocate(p, id, trackId, startUs)),
      id,
    )
  } catch (error) {
    notify(explain(error))
  }
}
export function duplicate() {
  const span = selectedSpan()
  if (!span) return
  let id: string | undefined
  try {
    const next = edit(state().history, (p) => {
      id = duplicateClip(p, span.clip.id)
    })
    commit(next, id, span.end)
  } catch (error) {
    notify(explain(error))
  }
}
export function trimEdge(edge: 'inUs' | 'outUs', us: number) {
  const span = selectedSpan()
  if (!span) return
  try {
    const next = edit(state().history, (p) => trim(p, span.clip.id, edge, us))
    const end = spanOf(span.clip.id, compile(next.project))!.end
    commit(
      next,
      span.clip.id,
      edge === 'inUs' ? span.start : Math.max(span.start, end - frameUs(1, next.project.canvas.fps)),
    )
  } catch (error) {
    notify(explain(error))
  }
}
/** The clip after the cut that a new dissolve goes on: the start of the selected clip, else its end. */
export function dissolveTarget() {
  const span = selectedSpan(),
    lane = span && state().timeline.lanes[span.trackIndex]
  if (span?.kind !== 'media' || lane?.type !== 'video' || lane.track.locked) return
  const index = [span.index, span.index + 1].find((i) => hasJoin(lane, i) && !lane.spans[i]!.lead)
  return index === undefined ? undefined : lane.spans[index]
}
export function addDissolve() {
  const target = dissolveTarget()
  if (!target) return
  applyTransition(target.clip.id, 'dissolve')
}
/** Keep the existing length when changing the style of an active transition. */
export function applyTransition(id: string, kind: Transition | null) {
  const target = spanOf(id)
  if (target?.kind !== 'media') return
  try {
    const next = edit(state().history, (p) => {
      if (!kind || !target.lead) setDissolve(p, id, kind ? US : 0)
      if (kind) setTransition(p, id, kind)
    })
    commit(next, id, spanOf(id, compile(next.project))!.start)
  } catch (error) {
    notify(explain(error))
  }
}
/** Mutes or unmutes every track. */
export function muteAll(muted: boolean) {
  change((p) => {
    for (const track of p.sequence.tracks) if (track.type !== 'title') track.muted = muted
  })
}
export async function switchProject(project: Project, restoring = false) {
  if (!restoring && state().busy) return
  set({ busy: 'Opening project…', notice: '' })
  player.pause()
  clearTimeout(timer)
  try {
    if (!restoring && state().status !== 'New' && !(await save())) return
    const p = readProject(project)
    await restoreMedia(p.assets)
    const missing = p.assets.some((a) => !media(a))
    set({
      history: history(p),
      timeline: compile(p),
      selected: null,
      status: restoring ? 'Saved' : 'Unsaved',
      volatile: false,
    })
    player.load(p)
    player.seek(0)
    if (missing) notify('Some media is missing. Relink original files from the media library.')
    if (!restoring) await save()
  } catch (error) {
    notify(explain(error))
  } finally {
    set({ busy: '' })
  }
}
export async function boot() {
  // Best effort. Some origins have no file storage.
  void removeStaleOutputs().catch(() => undefined)
  // Titles are measured when drawn, so their fonts come first.
  await loadFonts().catch(() => notify('Bundled title fonts did not load. Reload the editor to try again.'))
  try {
    const p = await lastProject()
    if (p) await switchProject(p, true)
    else player.load(state().history.project)
  } catch {
    notify('Could not restore a saved project. Keep a JSON backup and your source files.')
  } finally {
    set({ busy: '' })
  }
}
export async function importProject(file: File) {
  try {
    if (file.size > 12 * 1024 * 1024) throw Error('Project exceeds the 12 MB metadata limit.')
    const p = readProject(JSON.parse(await file.text()))
    await switchProject({ ...p, id: uid(), created: Date.now(), modified: Date.now() })
  } catch {
    notify('Cannot open this project. Check its version, source references and edit ranges.')
  }
}
export async function importFiles(files: File[], destination?: Target | 'sfx', original?: Asset) {
  if (state().busy) return
  player.pause()
  set({ busy: 'Reading media…', notice: '' })
  const errors: string[] = []
  const audioOnly = destination === 'sfx'
  const target = audioOnly ? undefined : destination
  let at = target?.at
  // Several dropped files follow each other from the drop position.
  const place = (asset: Asset) => {
    if (!target) return
    const end = addClip(asset, { trackId: target.trackId, at })
    if (at !== undefined) at = end
  }
  for (const file of files) {
    try {
      set({ busy: 'Importing ' + file.name })
      if (!audioOnly && isSubtitle(file)) {
        if (original) throw Error('Relink with the original media file.')
        const cues = await readSubtitles(file)
        const { width, height } = state().history.project.canvas
        const bengali = cues.some((cue) => /\p{Script=Bengali}/u.test(cue.text))
        const { title } = captionStyle(width / height, bengali)
        // File timestamps are relative to sequence zero, independent of the playhead or drop position.
        insertSubtitles(cues, title, file.name)
        continue
      }
      const assets = state().history.project.assets
      const same = assets.filter(
        (a) => a.name === file.name && a.size === file.size && (!audioOnly || (a.kind === 'audio' && !a.sfx)),
      )
      // Copying a file changes its date, so a missing file is also found without it.
      const match = same.find((a) => a.modified === file.lastModified) ?? same.find((a) => !media(a))
      if (!original && match && media(match)) {
        if (target) place(match)
        else errors.push(file.name + ' is already in the library.')
        continue
      }
      const replace = original ?? match
      const { asset, persisted } = await ingest(file, replace, audioOnly)
      const next = edit(state().history, (p) => {
        if (replace) p.assets[p.assets.findIndex((a) => a.id === replace.id)] = asset
        else p.assets.push(asset)
      })
      commit(next)
      if (!persisted) set({ volatile: true })
      place(asset)
    } catch (error) {
      errors.push(file.name + ' · ' + explain(error))
    }
  }
  set({ busy: '', notice: errors.join(' · ') })
}
window.addEventListener('pagehide', () => {
  if (state().status === 'Unsaved') void save()
})
document.addEventListener('visibilitychange', () => {
  if (document.hidden && state().status === 'Unsaved') void save()
})
