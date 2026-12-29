import { useState } from 'react'
import { RotateCcw } from 'lucide-react'
import {
  bindings,
  commandIds,
  isCustom,
  keyName,
  keysOf,
  setShortcut,
  shortcutOf,
  type CommandId,
} from '../../config/shortcuts'
import { commands, type Actions } from '../../config/commands'
import { explain } from '../../stores/editor'
import { Dialog } from '../ui/dialog'
import { Button } from '../ui/button'

export function Commands({ close, actions }: { close: () => void; actions: Actions }) {
  const [query, setQuery] = useState('')
  const [index, move] = useState(0)
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  const list = commandIds.filter(
    (id) => id !== 'find' && words.every((w) => bindings[id].label.toLowerCase().includes(w)),
  )
  const run = (id?: CommandId) => {
    if (!id) return
    // Close first, because a command may open another dialog.
    close()
    commands[id](actions)
  }
  return (
    <Dialog title="Find a command" close={close}>
      <input
        autoFocus
        type="search"
        aria-label="Search commands"
        placeholder="Type what you want to do"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value)
          move(0)
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') move(Math.min(list.length - 1, index + 1))
          else if (e.key === 'ArrowUp') move(Math.max(0, index - 1))
          else if (e.key === 'Enter') run(list[index])
          else return
          e.preventDefault()
        }}
      />
      <div className="commands scroll">
        {list.map((id, i) => (
          <button key={id} className={i === index ? 'chosen' : ''} onClick={() => run(id)}>
            {bindings[id].label}
            {keysOf(id)[0] && <kbd>{keyName(keysOf(id)[0]!)}</kbd>}
          </button>
        ))}
        {!list.length && <p className="hint">Nothing has that name.</p>}
      </div>
    </Dialog>
  )
}
/** List of shortcuts. Click one and press other keys to change it. */
export function Shortcuts() {
  const [waiting, wait] = useState<CommandId | null>(null)
  const [error, fail] = useState('')
  const put = (id: CommandId, key: string | null) => {
    try {
      setShortcut(id, key)
      fail('')
    } catch (e) {
      fail(explain(e))
    }
    wait(null)
  }
  return (
    <>
      <p className="hint">Click a shortcut, then press the keys you want.</p>
      {error && <p role="alert">{error}</p>}
      <div className="shortcuts scroll">
        {commandIds.map((id) => (
          <div className="field" key={id}>
            {bindings[id].label}
            <span className="row">
              {isCustom(id) && (
                <Button title={'Reset shortcut · ' + bindings[id].label} onClick={() => put(id, null)}>
                  <RotateCcw />
                </Button>
              )}
              <button
                className="key-button"
                aria-label={'Change shortcut · ' + bindings[id].label}
                onClick={() => wait(id)}
                onBlur={() => wait(null)}
                onKeyDown={(e) => {
                  if (waiting !== id) return
                  e.preventDefault()
                  e.stopPropagation()
                  if (e.key === 'Escape') {
                    wait(null)
                    return
                  }
                  const key = shortcutOf(e)
                  if (key) put(id, key)
                }}
              >
                <kbd>{waiting === id ? 'Press keys…' : keysOf(id).map(keyName).join(' or ') || 'None'}</kbd>
              </button>
            </span>
          </div>
        ))}
        <div className="field">
          Move clip without snapping<kbd>Alt + drag</kbd>
        </div>
      </div>
    </>
  )
}
