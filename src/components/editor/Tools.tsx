import { useEffect, useRef, useState } from 'react'
import { runTool, soundOnly } from '../../engine/tools/client'
import { stages, type Task, type ToolResult } from '../../engine/tools/job'
import { duck, type Range } from '../../engine/timeline'
import { change, closeTool, cutSilence, explain, state, useEditor, type Tool } from '../../stores/editor'
import { Dialog } from '../ui/dialog'
import { Button } from '../ui/button'

type Progress = Extract<ToolResult, { stage: string }>
/** Runs one task at a time and reports its progress. */
function useTask(done: (result: ToolResult) => void | Promise<void>) {
  const [progress, setProgress] = useState<Progress | null>(null)
  const [error, fail] = useState('')
  const stop = useRef<(() => void) | null>(null)
  useEffect(() => () => stop.current?.(), [])
  const start = (task: Task) => {
    fail('')
    try {
      setProgress({ stage: task.task === 'copy' || task.task === 'follow' ? 'look' : 'sound', fraction: 0 })
      stop.current = runTool(task, state().history.project, (result) => {
        if ('stage' in result) {
          setProgress(result)
          return
        }
        stop.current = null
        if ('error' in result) {
          setProgress(null)
          fail(result.error)
          return
        }
        void (async () => {
          try {
            await done(result)
          } catch (e) {
            fail(explain(e))
          }
          setProgress(null)
        })()
      })
    } catch (e) {
      setProgress(null)
      fail(explain(e))
    }
  }
  const cancel = () => {
    stop.current?.()
    stop.current = null
    setProgress(null)
  }
  return { progress, error, start, cancel }
}
function Running({ progress, cancel }: { progress: Progress; cancel: () => void }) {
  return (
    <>
      <p role="status">
        {stages[progress.stage]} · {Math.round(progress.fraction * 100)}%
      </p>
      <progress max={1} value={progress.fraction} />
      <Button size="md" variant="outline" onClick={cancel}>
        Cancel
      </Button>
    </>
  )
}
/** Dialog for a task that was started from another part of the editor. */
export function ToolDialog({ tool }: { tool: Tool }) {
  const { progress, error, start, cancel } = useTask(async (result) => {
    await tool.done(result)
    closeTool()
  })
  const started = useRef(false)
  useEffect(() => {
    if (tool.ask || started.current) return
    started.current = true
    start(tool.task)
  })
  return (
    <Dialog title={tool.title} close={closeTool}>
      {tool.ask && <p className="hint">{tool.ask}</p>}
      {error && <p role="alert">{error}</p>}
      {progress ? (
        <Running
          progress={progress}
          cancel={() => {
            cancel()
            closeTool()
          }}
        />
      ) : (
        (tool.ask || error) && (
          <Button size="md" onClick={() => start(tool.task)}>
            {error ? 'Try again' : 'Start'}
          </Button>
        )
      )}
    </Dialog>
  )
}
function TrackChoice({
  label,
  value,
  set,
  disabled,
}: {
  label: string
  value: string
  set: (id: string) => void
  disabled: boolean
}) {
  const sources = useEditor((s) => s.timeline.sources).filter((l) => l.spans.some((s) => s.asset.audio))
  return (
    <label>
      {label}
      <select value={value} disabled={disabled} onChange={(e) => set(e.target.value)}>
        <option value="">Everything you can hear</option>
        {sources.map(({ track }) => (
          <option key={track.id} value={track.id}>
            Only {track.name}
          </option>
        ))}
      </select>
    </label>
  )
}
const seconds = (us: number) => (us / 1e6).toFixed(1) + ' s'
/** Times between passages of speech, including the start and the end. */
function pausesOf(speech: readonly Range[], total: number, least: number) {
  const edges = [0, ...speech.flatMap((s) => [s.from, s.to]), total]
  const list: Range[] = []
  for (let i = 0; i < edges.length; i += 2) {
    const [from, to] = [edges[i]!, edges[i + 1]!]
    if (to - from >= least) list.push({ from, to })
  }
  return list
}
export function Silence({ close }: { close: () => void }) {
  const project = useEditor((s) => s.history.project),
    total = useEditor((s) => s.timeline.total)
  const [trackId, setTrack] = useState('')
  const [pause, setPause] = useState(0.8)
  const [found, setFound] = useState<Range[] | null>(null)
  const { progress, error, start, cancel } = useTask((result) => {
    // The passages keep a short margin on both sides, so words are never clipped.
    if ('sound' in result)
      setFound(result.sound.speech.length ? pausesOf(result.sound.speech, total, 0.2e6) : [])
  })
  const length = found?.reduce((sum, r) => sum + r.to - r.from, 0) ?? 0
  return (
    <Dialog title="Cut silent parts" close={close}>
      <TrackChoice
        label="Voice"
        value={trackId}
        disabled={!!progress}
        set={(id) => {
          setTrack(id)
          setFound(null)
        }}
      />
      <label>
        Cut pauses longer than
        <select
          value={pause}
          disabled={!!progress}
          onChange={(e) => {
            setPause(+e.target.value)
            setFound(null)
          }}
        >
          <option value={0.5}>0.5 seconds · fast</option>
          <option value={0.8}>0.8 seconds · natural</option>
          <option value={1.5}>1.5 seconds · relaxed</option>
        </select>
      </label>
      <p className="hint">
        Video, titles and the voice stay together. If you choose the voice track, music on other audio tracks
        keeps playing. You can undo this.
      </p>
      {error && <p role="alert">{error}</p>}
      {found && !progress && (
        <p role="status">
          {found.length
            ? found.length + ' silent parts, ' + seconds(length) + ' in total.'
            : 'No silent parts were found.'}
        </p>
      )}
      {progress ? (
        <Running progress={progress} cancel={cancel} />
      ) : found?.length ? (
        <Button
          size="md"
          onClick={() => {
            if (cutSilence(trackId || null, found)) close()
          }}
        >
          Cut {found.length} silent parts
        </Button>
      ) : (
        <Button
          size="md"
          disabled={!total}
          onClick={() => start({ task: 'sound', project: soundOnly(project, trackId), pause })}
        >
          Find silent parts
        </Button>
      )}
    </Dialog>
  )
}
export function Duck({ close }: { close: () => void }) {
  const project = useEditor((s) => s.history.project)
  const sources = useEditor((s) => s.timeline.sources)
  const musics = sources.filter((l) => l.type === 'audio' && l.spans.length && !l.track.locked)
  const [music, setMusic] = useState(musics.at(0)?.track.id ?? '')
  const voices = sources.filter((l) => l.track.id !== music && l.spans.some((s) => s.asset.audio))
  const [chosen, setVoice] = useState('')
  const voice = voices.find((l) => l.track.id === chosen)?.track.id ?? voices.at(0)?.track.id ?? ''
  const [depth, setDepth] = useState(0.25)
  const { progress, error, start, cancel } = useTask((result) => {
    if (!('sound' in result)) return
    if (!result.sound.speech.length) throw Error('No speech was found on the voice track.')
    change((p) => duck(p, music, result.sound.speech, depth))
    close()
  })
  const pick = (label: string, value: string, list: typeof sources, set: (id: string) => void) => (
    <label>
      {label}
      <select value={value} disabled={!!progress} onChange={(e) => set(e.target.value)}>
        {list.map(({ track }) => (
          <option key={track.id} value={track.id}>
            {track.name}
          </option>
        ))}
      </select>
    </label>
  )
  const ready = !!music && !!voice
  return (
    <Dialog title="Lower music under speech" close={close}>
      {pick('Music', music, musics, setMusic)}
      {pick('Voice', voice, voices, setVoice)}
      <label>
        Music while somebody speaks
        <select value={depth} disabled={!!progress} onChange={(e) => setDepth(+e.target.value)}>
          <option value={0.45}>A little quieter</option>
          <option value={0.25}>Quieter</option>
          <option value={0.1}>Much quieter</option>
        </select>
      </label>
      <p className="hint">
        {ready
          ? 'Run this again after you move the voice or the music.'
          : 'Put the music on an audio track of its own, and the voice on another track.'}
      </p>
      {error && <p role="alert">{error}</p>}
      {progress ? (
        <Running progress={progress} cancel={cancel} />
      ) : (
        <Button
          size="md"
          disabled={!ready}
          onClick={() => start({ task: 'sound', project: soundOnly(project, voice), pause: 0.5 })}
        >
          Lower the music
        </Button>
      )}
    </Dialog>
  )
}
