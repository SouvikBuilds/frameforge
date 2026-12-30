/** Everything that has a shortcut or can be found by name. Keys are written as shortcutOf returns them. */
export const bindings = {
  play: { label: 'Play or pause', keys: ['space'] as string[] },
  back: { label: 'Step one frame back', keys: ['arrowleft'] as string[] },
  forward: { label: 'Step one frame forward', keys: ['arrowright'] as string[] },
  start: { label: 'Go to the beginning', keys: ['home'] as string[] },
  end: { label: 'Go to the end', keys: ['end'] as string[] },
  split: { label: 'Split at playhead', keys: ['s'] as string[] },
  title: { label: 'Add title at playhead', keys: ['t'] as string[] },
  delete: { label: 'Delete clip and close gap', keys: ['delete', 'backspace'] as string[] },
  lift: { label: 'Delete clip and leave gap', keys: ['shift+delete', 'shift+backspace'] as string[] },
  duplicate: { label: 'Duplicate clip', keys: ['mod+d'] as string[] },
  transition: { label: 'Add a transition', keys: [] as string[] },
  undo: { label: 'Undo', keys: ['mod+z'] as string[] },
  redo: { label: 'Redo', keys: ['mod+shift+z'] as string[] },
  save: { label: 'Save locally', keys: ['mod+s'] as string[] },
  zoomIn: { label: 'Zoom timeline in', keys: ['+', '='] as string[] },
  zoomOut: { label: 'Zoom timeline out', keys: ['-'] as string[] },
  find: { label: 'Find a command', keys: ['mod+k'] as string[] },
  elements: { label: 'Add a shape, sticker or picture', keys: [] as string[] },
  quotes: { label: 'Add a quote', keys: [] as string[] },
  subtitles: { label: 'Import SRT or VTT files or make automatic subtitles', keys: [] as string[] },
  silence: { label: 'Cut silent parts', keys: [] as string[] },
  duck: { label: 'Lower music under speech', keys: [] as string[] },
  export: { label: 'Export video', keys: [] as string[] },
  new: { label: 'New project', keys: [] as string[] },
  openProject: { label: 'Open project', keys: [] as string[] },
  help: { label: 'Keyboard shortcuts', keys: ['?'] as string[] },
}
export type CommandId = keyof typeof bindings
export const commandIds = Object.keys(bindings) as CommandId[]

type Pressed = Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'shiftKey' | 'altKey'>
/** Name of a pressed combination, or nothing for a modifier alone. */
export function shortcutOf(e: Pressed) {
  const key = e.key === ' ' ? 'space' : e.key.toLowerCase()
  if (e.altKey || ['shift', 'control', 'meta', 'alt', 'tab', 'escape', 'enter', 'dead'].includes(key)) return
  // Shift is already part of signs such as ? and +.
  const sign = key.length === 1 && !/[a-z]/.test(key)
  return (e.ctrlKey || e.metaKey ? 'mod+' : '') + (e.shiftKey && !sign ? 'shift+' : '') + key
}
const storeKey = 'frameforge-shortcuts'
type Custom = Partial<Record<CommandId, string>>
function read(): Custom {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(storeKey) ?? '{}')
    if (!value || typeof value !== 'object') return {}
    return Object.fromEntries(
      Object.entries(value).filter(([id, key]) => id in bindings && typeof key === 'string'),
    )
  } catch {
    return {}
  }
}
let custom = read()
export const keysOf = (id: CommandId): string[] => (custom[id] ? [custom[id]] : bindings[id].keys)
/** Gives a command its own shortcut, or its first one back. A shortcut has only one command. */
export function setShortcut(id: CommandId, key: string | null) {
  const taken = key && commandIds.find((other) => other !== id && keysOf(other).includes(key))
  if (taken) throw Error('“' + bindings[taken].label + '” already uses this shortcut.')
  const { [id]: _, ...rest } = custom
  custom = key ? { ...rest, [id]: key } : rest
  try {
    localStorage.setItem(storeKey, JSON.stringify(custom))
  } catch {
    // The choice still applies to this session.
  }
}
export const isCustom = (id: CommandId) => !!custom[id]
export const commandFor = (key: string) => commandIds.find((id) => keysOf(id).includes(key))
const names: Record<string, string> = {
  arrowleft: '←',
  arrowright: '→',
  arrowup: '↑',
  arrowdown: '↓',
  mod: '⌘/Ctrl',
}
export const keyName = (key: string) =>
  key
    .split(/(?<=.)\+/)
    .map((part) => names[part] ?? part[0]!.toUpperCase() + part.slice(1))
    .join(' ')
