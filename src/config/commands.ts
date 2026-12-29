import { player } from '../engine/playback/player'
import { addDissolve, addTitle, cut, duplicate, erase, save, state, undo } from '../stores/editor'
import type { CommandId } from './shortcuts'
import type { Modal } from '../components/editor/Toolbar'

export type Actions = { open: (value: Modal) => void; zoom: (steps: number) => void }
/** What each command does. Names and shortcuts are in shortcuts.ts. */
export const commands: Record<CommandId, (actions: Actions) => void> = {
  play: () => player.toggle(),
  back: () => player.step(-1),
  forward: () => player.step(1),
  start: () => player.seek(0),
  end: () => player.seek(state().timeline.total),
  split: () => cut(),
  title: () => addTitle(),
  delete: () => erase(),
  lift: () => erase(true),
  duplicate: () => duplicate(),
  transition: () => addDissolve(),
  undo: () => undo(),
  redo: () => undo(true),
  save: () => void save(),
  zoomIn: ({ zoom }) => zoom(8),
  zoomOut: ({ zoom }) => zoom(-8),
  find: ({ open }) => open('commands'),
  elements: ({ open }) => open('elements'),
  quotes: ({ open }) => open('quotes'),
  subtitles: ({ open }) => open('subtitles'),
  silence: ({ open }) => open('silence'),
  duck: ({ open }) => open('duck'),
  export: ({ open }) => {
    if (state().timeline.total) open('export')
  },
  new: ({ open }) => open('new'),
  openProject: ({ open }) => open('open'),
  help: ({ open }) => open('help'),
}
