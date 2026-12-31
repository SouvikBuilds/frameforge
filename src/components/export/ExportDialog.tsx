import { useEffect, useMemo, useRef, useState } from 'react'
import { Download, ArrowUpRight, CheckCircle2 } from 'lucide-react'
import { Dialog } from '../ui/dialog'
import { Button } from '../ui/button'
import { useEditor, explain } from '../../stores/editor'
import {
  bitrateMbps,
  exportSizes,
  recommendedBitrate,
  resolutionLabel,
  supported,
  type Format,
} from '../../engine/export/options'
import { download, runExport } from '../../engine/export/client'
import { timecode } from '../../engine/timeline'

export function ExportDialog({ close }: { close: () => void }) {
  const {
    history: { project },
    timeline,
  } = useEditor()
  const sizes = useMemo(() => exportSizes(project.canvas), [project.canvas])
  const [size, setSize] = useState(0)
  const canvas = sizes[size]!
  // Both the codec probe and the renderer use this snapshot. The saved sequence stays unchanged.
  const output = useMemo(() => ({ ...project, canvas }), [project, canvas])
  const { width, height, fps } = canvas
  const has4K = useMemo(
    () =>
      timeline.videos.some(
        (lane) => lane.visible && lane.spans.some(({ asset }) => Math.max(asset.width, asset.height) >= 3840),
      ),
    [timeline],
  )
  const largerSize = sizes.some((s) => s.width > width)
  const [sound, setSound] = useState(timeline.sound)
  const [formats, setFormats] = useState<Format[] | null>(null),
    [codec, choose] = useState<Format['video']>('avc')
  const [bitrate, quality] = useState(() => recommendedBitrate(canvas))
  const [name, rename] = useState(project.name)
  const [error, fail] = useState('')
  const [progress, setProgress] = useState<number | null>(null)
  const [file, ready] = useState<Blob | null>(null)
  const stop = useRef<((downloaded?: boolean) => void) | null>(null)
  const downloaded = useRef(false)
  const format = formats?.find((f) => f.video === codec) ?? formats?.[0]
  const filename = name.trim() + '.' + format?.ext
  useEffect(() => {
    let live = true
    void supported(output, sound, bitrate)
      .then((list) => {
        if (live) setFormats(list)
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
  }, [output, sound, bitrate])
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
      stop.current = runExport({ project: output, format, bitrate, sound }, (result) => {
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
            Resolution
            <select
              aria-label="Resolution"
              value={size}
              onChange={(e) => {
                const next = +e.target.value
                setFormats(null)
                fail('')
                setSize(next)
                quality(recommendedBitrate(sizes[next]!))
              }}
            >
              {sizes.map((c, i) => (
                <option key={i} value={i}>
                  {resolutionLabel(c)}
                  {i === 0 ? ' (sequence)' : ''}
                </option>
              ))}
            </select>
          </label>
          {has4K && largerSize && (
            <p className="hint">
              Your timeline includes 4K footage. Choose a larger resolution to keep more detail.
            </p>
          )}
          <label>
            Format
            <select
              aria-label="Format"
              disabled={!formats?.length}
              value={format?.video ?? ''}
              onChange={(e) => choose(e.target.value as Format['video'])}
            >
              {formats?.length ? (
                formats.map((f) => (
                  <option key={f.video} value={f.video}>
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
              aria-label="Video bitrate"
              value={bitrate}
              onChange={(e) => {
                setFormats(null)
                quality(+e.target.value)
              }}
            >
              {bitrateMbps.map((n) => (
                <option value={n * 1e6} key={n}>
                  {n} Mbps{n * 1e6 === recommendedBitrate(canvas) ? ' (recommended)' : ''}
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
              This browser has no compatible encoder for these settings. Try a lower resolution or bitrate.
              {sound ? ' You can also try turning off audio.' : ''}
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
