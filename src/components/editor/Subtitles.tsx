import { useEffect, useRef, useState } from 'react'
import { FileUp } from 'lucide-react'
import { isSubtitle, subtitleFormats } from '../../engine/media/subtitles'
import { runTool, soundOnly } from '../../engine/tools/client'
import { stages, type ToolResult } from '../../engine/tools/job'
import { languageIds, languages, runs, type LanguageId } from '../../engine/speech/models'
import { deleteModels, storedModelFiles } from '../../engine/speech/store'
import { addSubtitles, explain, importFiles, useEditor } from '../../stores/editor'
import { Dialog } from '../ui/dialog'
import { Button } from '../ui/button'

type Progress = Extract<ToolResult, { stage: string }>
export function Subtitles({ close }: { close: () => void }) {
  const project = useEditor((s) => s.history.project)
  const sources = useEditor((s) => s.timeline.sources).filter((l) => l.spans.some((s) => s.asset.audio))
  const [language, setLanguage] = useState<LanguageId>('en')
  const [trackId, setTrack] = useState('')
  const [progress, setProgress] = useState<Progress | null>(null)
  const [error, fail] = useState('')
  const [stored, setStored] = useState<string[]>([])
  const input = useRef<HTMLInputElement>(null)
  const stop = useRef<(() => void) | null>(null)
  const check = () =>
    void storedModelFiles().then(
      (keys) => setStored(keys.map(String)),
      () => setStored([]),
    )
  useEffect(() => {
    check()
    return () => stop.current?.()
  }, [])
  const { megabytes, model, note } = languages[language]
  const ready = stored.some((key) => key.includes(model) && key.endsWith('.onnx'))
  const start = () => {
    fail('')
    try {
      setProgress({ stage: 'sound', fraction: 0 })
      stop.current = runTool(
        { task: 'words', project: soundOnly(project, trackId), language },
        project,
        (result) => {
          if ('stage' in result) {
            setProgress(result)
            return
          }
          stop.current = null
          setProgress(null)
          if ('error' in result) fail(result.error)
          else if (
            'words' in result &&
            addSubtitles(result.words, languages[language].language === 'bengali')
          )
            close()
          check()
        },
      )
    } catch (e) {
      setProgress(null)
      fail(explain(e))
    }
  }
  return (
    <Dialog title="Subtitles" close={close}>
      <input
        ref={input}
        type="file"
        hidden
        accept={subtitleFormats}
        aria-label="Choose a subtitle file"
        onChange={(e) => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (!file) return
          if (!isSubtitle(file)) {
            fail('Choose an SRT or WebVTT file.')
            return
          }
          close()
          void importFiles([file])
        }}
      />
      <Button size="md" variant="outline" disabled={!!progress} onClick={() => input.current?.click()}>
        <FileUp /> Import subtitle file
      </Button>
      <p className="hint">
        SRT or WebVTT files add editable titles at their saved times from the start of the timeline.
      </p>
      <h3 className="border-t border-white/10 pt-4 font-medium">Automatic subtitles</h3>
      <label>
        Spoken language
        <select
          value={language}
          disabled={!!progress}
          onChange={(e) => setLanguage(e.target.value as LanguageId)}
        >
          {languageIds.map((id) => (
            <option key={id} value={id} disabled={!runs(id)}>
              {languages[id].name + (runs(id) ? '' : ' (needs WebGPU)')}
            </option>
          ))}
        </select>
      </label>
      <label>
        Listen to
        <select value={trackId} disabled={!!progress} onChange={(e) => setTrack(e.target.value)}>
          <option value="">Everything you can hear</option>
          {sources.map(({ track }) => (
            <option key={track.id} value={track.id}>
              Only {track.name}
            </option>
          ))}
        </select>
      </label>
      <p className="hint">
        {!sources.length && 'Add a clip with sound to generate subtitles. '}
        {note} Music makes recognition harder, so choose the track with the voice.{' '}
        {ready
          ? 'The speech model is already on this computer.'
          : 'The first time, this downloads about ' + megabytes + ' MB from Hugging Face and jsDelivr.'}{' '}
        Your sound is not uploaded.
      </p>
      {error && <p role="alert">{error}</p>}
      {progress ? (
        <>
          <p role="status">
            {stages[progress.stage]} · {Math.round(progress.fraction * 100)}%
          </p>
          <progress max={1} value={progress.fraction} />
          <Button
            size="md"
            variant="outline"
            onClick={() => {
              stop.current?.()
              stop.current = null
              setProgress(null)
            }}
          >
            Cancel subtitles
          </Button>
        </>
      ) : (
        <Button size="md" disabled={!sources.length} onClick={start}>
          Create subtitles
        </Button>
      )}
      {!progress && stored.length > 0 && (
        <Button
          size="md"
          variant="outline"
          onClick={() => void deleteModels().then(check, (e) => fail(explain(e)))}
        >
          Delete downloaded models
        </Button>
      )}
    </Dialog>
  )
}
