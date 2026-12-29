import { applyPatches, enablePatches, produceWithPatches, type Patch } from 'immer'
import { readProject, type Project } from '../../types/project'

enablePatches()
export type Edit = (p: Project) => void
type Transaction = { forward: Patch[]; reverse: Patch[] }
export function history(project: Project) {
  return { project, past: [] as Transaction[], future: [] as Transaction[] }
}
export type History = ReturnType<typeof history>
export function edit(h: History, command: Edit): History {
  const [draft, forward, reverse] = produceWithPatches(h.project, (p) => {
    command(p)
  })
  if (!forward.length) return h
  readProject(draft)
  const project = { ...draft, modified: Date.now() }
  return { project, past: [...h.past.slice(-79), { forward, reverse }], future: [] }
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
