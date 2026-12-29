import { applyPatches, enablePatches, produceWithPatches, type Patch } from 'immer'
import { readProject, type Project } from '../../types/project'

enablePatches()
export type Edit = (p: Project) => void
type Transaction = { forward: Patch[]; reverse: Patch[]; merge?: string }
export function history(project: Project) {
  return { project, past: [] as Transaction[], future: [] as Transaction[] }
}
export type History = ReturnType<typeof history>
/** Consecutive edits with the same merge key, such as typing, form one undo step. */
export function edit(h: History, command: Edit, merge?: string): History {
  const [draft, forward, reverse] = produceWithPatches(h.project, (p) => {
    command(p)
  })
  if (!forward.length) return h
  readProject(draft)
  const project = { ...draft, modified: Date.now() }
  const last = h.past.at(-1)
  if (merge && last?.merge === merge && !h.future.length) {
    const joined = {
      forward: [...last.forward, ...forward],
      reverse: [...reverse, ...last.reverse],
      merge,
    }
    return { project, past: [...h.past.slice(0, -1), joined], future: [] }
  }
  return { project, past: [...h.past.slice(-79), { forward, reverse, merge }], future: [] }
}
export function travel(h: History, redo = false): History {
  const source = redo ? h.future : h.past,
    target = redo ? h.past : h.future
  const entry = source.at(-1)
  if (!entry) return h
  const updated = applyPatches(h.project, redo ? entry.forward : entry.reverse)
  const project = { ...updated, modified: Date.now() }
  const reduced = source.slice(0, -1),
    extended = [...target, entry]
  return { project, past: redo ? extended : reduced, future: redo ? reduced : extended }
}
