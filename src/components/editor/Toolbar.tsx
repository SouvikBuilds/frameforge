import { useState } from 'react'
import {
  ArrowUpRight,
  FilePlus2,
  FolderOpen,
  Save,
  FileDown,
  Undo2,
  Redo2,
  Keyboard,
  PanelRight,
  PanelLeft,
  ChevronDown,
  Check,
  HardDrive,
} from 'lucide-react'
import { useEditor, change, undo, save } from '../../stores/editor'
import { download } from '../../engine/export/client'
import { detectCapabilities } from '../../services/capabilities'
import { Button } from '../ui/button'
import { Mark } from '../ui/mark'
import { Dialog } from '../ui/dialog'
import { brand } from '../../config/brand'
export type Modal = 'new' | 'open' | 'help' | 'quotes' | 'subtitles' | 'export' | null
type Props = {
  open: (value: Modal) => void
  left: boolean
  right: boolean
  toggleLeft: () => void
  toggleRight: () => void
}
export function Toolbar({ open, left, right, toggleLeft, toggleRight }: Props) {
  const {
    status,
    history: { project: p, past, future },
    timeline,
  } = useEditor()
  return (
    <header className="toolbar">
      <div className="brand">
        <Mark />
        <strong>{brand}</strong>
      </div>
      <div className="divider" />
      <Button title="New project" onClick={() => open('new')}>
        <FilePlus2 />
      </Button>
      <Button title="Open project" onClick={() => open('open')}>
        <FolderOpen />
      </Button>
      <Button title="Save project (⌘/Ctrl S)" onClick={() => void save()}>
        <Save />
      </Button>
      <Button
        title="Download project JSON"
        onClick={() =>
          download(
            new Blob([JSON.stringify(p, null, 2)], { type: 'application/json' }),
            p.name + '.frameforge.json',
          )
        }
      >
        <FileDown />
      </Button>
      <div className="divider" />
      <Button title="Undo (⌘/Ctrl Z)" disabled={!past.length} onClick={() => undo()}>
        <Undo2 />
      </Button>
      <Button title="Redo (⌘/Ctrl Shift Z)" disabled={!future.length} onClick={() => undo(true)}>
        <Redo2 />
      </Button>
      <div className="title-area">
        <input
          key={p.id + p.name}
          maxLength={100}
          title="Rename project"
          aria-label="Project name"
          defaultValue={p.name}
          style={{ width: Math.min(260, Math.max(96, p.name.length * 7.5 + 24)) }}
          onFocus={(e) => e.target.select()}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur()
          }}
          onBlur={(e) => {
            const value = e.target.value.trim() || p.name
            e.target.value = value
            change((d) => {
              d.name = value
            })
          }}
        />
        <span aria-live="polite" className="save-state">
          {status === 'Saved' ? <Check /> : <HardDrive />}
          {status === 'Saved' ? 'Saved locally' : status}
        </span>
      </div>
      <div className="grow" />
      <Button title="Show media library" className="layout-btn" aria-pressed={left} onClick={toggleLeft}>
        <PanelLeft />
      </Button>
      <Button title="Show inspector" className="layout-btn" aria-pressed={right} onClick={toggleRight}>
        <PanelRight />
      </Button>
      <Button title="Keyboard shortcuts and browser support" onClick={() => open('help')}>
        <Keyboard />
      </Button>
      <div className="divider" />
      <Button variant="default" size="md" disabled={!timeline.total} onClick={() => open('export')}>
        Export <ArrowUpRight />
      </Button>
    </header>
  )
}
export function Help({ close }: { close: () => void }) {
  const [caps] = useState(detectCapabilities)
  return (
    <Dialog title="Keyboard shortcuts" close={close}>
      <div className="shortcuts">
        {[
          ['Play / Pause', 'Space'],
          ['Step one frame', '← / →'],
          ['Split at playhead', 'S'],
          ['Add title at playhead', 'T'],
          ['Delete clip and close gap', 'Delete / Backspace'],
          ['Delete clip and leave gap', 'Shift + Delete'],
          ['Move clip without snapping', 'Alt + drag'],
          ['Beginning / end', 'Home / End'],
          ['Undo / Redo', '⌘ / Ctrl + Z / Shift Z'],
          ['Save locally', '⌘ / Ctrl + S'],
          ['Zoom timeline', '+ / −'],
        ].map(([label, key]) => (
          <div className="field" key={label}>
            {label}
            <kbd>{key}</kbd>
          </div>
        ))}
      </div>
      <details>
        <summary>
          Browser capabilities <ChevronDown />
        </summary>
        {Object.entries(caps).map(([name, value]) => (
          <div className="field" key={name}>
            {name}
            <b>{value ? 'Available' : 'Unavailable'}</b>
          </div>
        ))}
        <small>API availability only. Encoder support is checked separately for each export.</small>
      </details>
    </Dialog>
  )
}
