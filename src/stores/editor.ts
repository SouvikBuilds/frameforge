import { create } from 'zustand'
import { edit, history, travel, type Edit, type History } from '../engine/history'
import {
  addAudio,
  addCaptions,
  addTitle as insertTitle,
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
  split,
  trim,
  US,
  type Timeline,
} from '../engine/timeline'
import { newProject, readProject, uid, type Asset, type Project } from '../types/project'
import { ingest, media, restoreMedia } from '../engine/media/library'
import { lastProject, removeStaleOutputs, saveProject } from '../storage/local'
import { loadFonts } from '../engine/media/fonts'
import { captions, captionStyle } from '../engine/speech/captions'
import type { Word } from '../engine/speech/pieces'
import { quoteTitle, type Quote } from '../engine/media/quotes'
import { player } from '../engine/playback/player'

type Editor = {
  history: History
  timeline: Timeline
  selected: string | null
  busy: string
  notice: string
  status: 'New' | 'Unsaved' | 'Saving' | 'Saved' | 'Save failed'
  volatile: boolean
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
/** Adds a title at the playhead and shows it with its entrance finished. */
export function addTitle(style?: Parameters<typeof insertTitle>[3]) {
  const near = selectedSpan()
  let id = ''
  try {
    const next = edit(state().history, (p) => {
      id = insertTitle(p, player.snapshot().time, near?.kind === 'title' ? near.trackId : undefined, style)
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
/** Adds recognized words as subtitles in one undo step. */
export function addSubtitles(words: readonly Word[], bengali: boolean) {
  const { width, height } = state().history.project.canvas
  const { title, maxChars } = captionStyle(width / height, bengali)
  let id: string | undefined
  try {
    const next = edit(state().history, (p) => {
      id = addCaptions(p, captions(words, maxChars), title)
    })
    commit(next, id, id ? spanOf(id, compile(next.project))!.start : undefined)
    return true
  } catch (error) {
    notify(explain(error))
    return false
  }
}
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
  try {
    const next = edit(state().history, (p) => setDissolve(p, target.clip.id, US))
    // Show the middle of the new dissolve.
    commit(next, target.clip.id, spanOf(target.clip.id, compile(next.project))!.start)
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
export async function importFiles(files: File[], target?: Target, original?: Asset) {
  if (state().busy) return
  player.pause()
  set({ busy: 'Reading media…', notice: '' })
  const errors: string[] = []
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
      const assets = state().history.project.assets
      const match = assets.find(
        (a) => a.name === file.name && a.size === file.size && a.modified === file.lastModified,
      )
      if (!original && match && media(match)) {
        if (target) place(match)
        else errors.push(file.name + ' is already in the library.')
        continue
      }
      const replace = original ?? match
      const { asset, persisted } = await ingest(file, replace)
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
