import { useEffect, useRef, useState } from 'react'
import { Download, ArrowUpRight, CheckCircle2 } from 'lucide-react'
import { Dialog } from '../ui/dialog'
import { Button } from '../ui/button'
import { useEditor, explain } from '../../stores/editor'
import { supported, type Format } from '../../engine/export/options'
import { download, runExport } from '../../engine/export/client'
import { timecode } from '../../engine/timeline'

export function ExportDialog({ close }: { close: () => void }) {
  const {
    history: { project },
    timeline,
  } = useEditor()
  const { width, height, fps } = project.canvas
  const [sound, setSound] = useState(timeline.sound)
  const [formats, setFormats] = useState<Format[] | null>(null),
    [index, choose] = useState(0)
  const [bitrate, quality] = useState(6000000)
  const [name, rename] = useState(project.name)
  const [error, fail] = useState('')
  const [progress, setProgress] = useState<number | null>(null)
  const [file, ready] = useState<Blob | null>(null)
  const stop = useRef<((downloaded?: boolean) => void) | null>(null)
  const downloaded = useRef(false)
  const format = formats?.[index]
  const filename = name.trim() + '.' + format?.ext
  useEffect(() => {
    let live = true
    void supported(project, sound, bitrate)
      .then((list) => {
        if (live) {
          choose(0)
          setFormats(list)
        }
      })
      .catch((e) => {
        if (live) {
          fail(explain(e))
          setFormats([])
        }
      })
    return () => {
      live = false
    }
  }, [project, sound, bitrate])
  useEffect(() => () => stop.current?.(downloaded.current), [])
  function start() {
    if (!format) return
    fail('')
    setProgress(0)
    const onError = (message: string) => {
      stop.current?.()
      stop.current = null
      fail(message)
      setProgress(null)
    }
    try {
      stop.current = runExport({ project, format, bitrate, sound }, (result) => {
        if ('error' in result) onError(result.error)
        else if ('file' in result) {
          ready(result.file)
          setProgress(1)
        } else setProgress(result.progress)
      })
    } catch (e) {
      onError(explain(e))
    }
  }
  return (
    <Dialog title="Export video" close={close}>
      <div className="summary">
        {width} × {height} &nbsp; · &nbsp; {fps} fps &nbsp; · &nbsp; {timecode(timeline.total, fps)}
      </div>
      {progress === null ? (
        <>
          <label>
            File name
            <input
              aria-label="File name"
              value={name}
              maxLength={170}
              onChange={(e) => rename(e.target.value)}
            />
          </label>
          <label>
            Format
            <select
              aria-label="Format"
              disabled={!formats?.length}
              value={index}
              onChange={(e) => choose(+e.target.value)}
            >
              {formats?.length ? (
                formats.map((f, i) => (
                  <option key={f.video} value={i}>
                    {f.name}
                    {sound ? ' + ' + f.audio.toUpperCase() : ''}
                  </option>
                ))
              ) : (
                <option>{formats ? 'No supported encoders' : 'Checking codecs…'}</option>
              )}
            </select>
          </label>
          <label>
            Video bitrate
            <select
              value={bitrate}
              onChange={(e) => {
                setFormats(null)
                quality(+e.target.value)
              }}
            >
              {[2, 4, 6, 10, 16, 24].map((n) => (
                <option value={n * 1000000} key={n}>
                  {n} Mbps
                </option>
              ))}
            </select>
          </label>
          {timeline.sound ? (
            <label className="check">
              <input
                type="checkbox"
                checked={sound}
                onChange={(e) => {
                  setFormats(null)
                  setSound(e.target.checked)
                }}
              />
              Include audio
            </label>
          ) : (
            <p className="hint">
              {timeline.sources.some((lane) => lane.spans.some((s) => s.asset.audio))
                ? 'All tracks with sound are muted. Video only.'
                : 'This sequence has no audio.'}
            </p>
          )}
          {formats && !formats.length && (
            <p role="alert">
              This browser has no compatible encoder for these settings. Try desktop Chrome
              {sound ? ' or disable audio' : ''}.
            </p>
          )}
          {error && <p role="alert">{error}</p>}
          <div className="actions">
            <Button size="md" onClick={close}>
              Cancel
            </Button>
            <Button size="md" variant="default" disabled={!format || !name.trim()} onClick={start}>
              Start export
              <ArrowUpRight />
            </Button>
          </div>
        </>
      ) : file ? (
        <>
          <h2>
            <CheckCircle2 />
            Export ready
          </h2>
          <p className="truncate">
            {filename} · {(file.size / 1e6).toFixed(2)} MB
          </p>
          <div className="actions">
            <Button size="md" onClick={close}>
              Done
            </Button>
            <Button
              size="md"
              variant="default"
              onClick={() => {
                downloaded.current = true
                download(file, filename)
              }}
            >
              <Download />
              Download video
            </Button>
          </div>
        </>
      ) : (
        <>
          <h2>
            {progress >= 0.98 ? 'Checking output' : 'Encoding video'} · {Math.floor(progress * 100)}%
          </h2>
          <progress max={1} value={progress} />
          <Button variant="outline" onClick={close} size="md">
            Cancel export
          </Button>
        </>
      )}
    </Dialog>
  )
}
