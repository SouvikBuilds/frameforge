import { useCallback, useEffect, useState } from 'react'
import { X, LoaderCircle } from 'lucide-react'
import { Library } from '../components/media/Library'
import { Preview } from '../components/preview/Preview'
import { Inspector } from '../components/inspector/Inspector'
import { Timeline } from '../components/timeline/Timeline'
import { Toolbar, Help, type Modal } from '../components/editor/Toolbar'
import { Subtitles } from '../components/editor/Subtitles'
import { Quotes } from '../components/editor/Quotes'
import { Create, Projects } from '../components/editor/Projects'
import { ExportDialog } from '../components/export/ExportDialog'
import { Button } from '../components/ui/button'
import { player } from '../engine/playback/player'
import { clamp } from '../engine/timeline'
import { addTitle, boot, cut, erase, notify, save, state, undo, useEditor } from '../stores/editor'

export function App() {
  const [dialog, show] = useState<Modal>(null)
  const [left, library] = useState(true),
    [right, inspect] = useState(true)
  const [zoom, setZoom] = useState(40)
  const [height, resize] = useState(32)
  const busy = useEditor((s) => s.busy),
    notice = useEditor((s) => s.notice),
    volatile = useEditor((s) => s.volatile)
  const open = useCallback((value: Modal) => {
    player.pause()
    show(value)
  }, [])
  const close = () => show(null)
  useEffect(() => {
    void boot()
  }, [])
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (
        dialog ||
        busy ||
        e.defaultPrevented ||
        e.altKey ||
        (e.target instanceof Element && e.target.closest('input,textarea,select,[contenteditable=true]'))
      )
        return
      const k = e.key.toLowerCase(),
        mod = e.ctrlKey || e.metaKey
      if (mod && k === 'z') {
        e.preventDefault()
        undo(e.shiftKey)
        return
      }
      if (mod && k === 's') {
        e.preventDefault()
        void save()
        return
      }
      if (mod) return
      switch (k) {
        case ' ':
          player.toggle()
          break
        case 'arrowleft':
          player.step(-1)
          break
        case 'arrowright':
          player.step(1)
          break
        case 'home':
          player.seek(0)
          break
        case 'end':
          player.seek(state().timeline.total)
          break
        case 't':
          addTitle()
          break
        case 's':
          cut()
          break
        case 'delete':
        case 'backspace':
          erase(e.shiftKey)
          break
        case '+':
        case '=':
          setZoom((z) => Math.min(104, z + 8))
          break
        case '-':
          setZoom((z) => Math.max(-80, z - 8))
          break
        case '?':
          open('help')
          break
        default:
          return
      }
      e.preventDefault()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [dialog, busy, open])
  return (
    <div className="editor" onDragOver={(e) => e.preventDefault()} onDrop={(e) => e.preventDefault()}>
      <Toolbar
        open={open}
        left={left}
        right={right}
        toggleLeft={() => library(!left)}
        toggleRight={() => inspect(!right)}
      />
      <div className={'workspace ' + (!left ? 'hide-left ' : '') + (!right ? 'hide-right' : '')}>
        <Library />
        <Preview />
        <Inspector />
      </div>
      <div
        className="resizer"
        role="separator"
        tabIndex={0}
        aria-label="Timeline height"
        aria-valuenow={Math.round(height)}
        aria-valuemin={22}
        aria-valuemax={56}
        onKeyDown={(e) => {
          if (['ArrowUp', 'ArrowDown'].includes(e.key))
            resize(clamp(height + (e.key === 'ArrowUp' ? 2 : -2), 22, 56))
        }}
        onPointerDown={(e) => {
          const el = e.currentTarget
          el.setPointerCapture(e.pointerId)
          el.onpointermove = (ev) => resize(clamp(100 - (ev.clientY / window.innerHeight) * 100, 22, 56))
          el.onlostpointercapture = () => {
            el.onpointermove = null
          }
        }}
      />
      <div className="bottom" style={{ height: height + 'dvh' }}>
        <Timeline
          openQuotes={() => open('quotes')}
          openSubtitles={() => open('subtitles')}
          zoom={zoom}
          setZoom={(v) => setZoom(clamp(v, -80, 104))}
        />
      </div>
      {dialog === 'new' && <Create close={close} />}
      {dialog === 'open' && <Projects close={close} />}
      {dialog === 'export' && <ExportDialog close={close} />}
      {dialog === 'subtitles' && <Subtitles close={close} />}
      {dialog === 'quotes' && <Quotes close={close} />}
      {dialog === 'help' && <Help close={close} />}
      {busy && (
        <div className="busy">
          <div role="status">
            <LoaderCircle className="animate-spin" />
            {busy}
          </div>
        </div>
      )}
      {(notice || volatile) && (
        <div role="alert" className="notice">
          {notice || 'Storage full. Keep original files to relink after reload.'}
          {notice && (
            <Button title="Dismiss" onClick={() => notify('')}>
              <X />
            </Button>
          )}
        </div>
      )}
    </div>
  )
}
