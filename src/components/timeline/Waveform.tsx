import { useEffect, useRef } from 'react'
import { fadeGain } from '../../engine/audio/fade'
import type { Peaks } from '../../engine/media/library'
import { pointGain, type AudioSpan } from '../../engine/timeline'

const maxWidth = 2000
/** Draws the used part of the file with its fades. The canvas is capped and stretches at high zoom. */
export function Waveform({ peaks, span, width }: { peaks: Peaks; span: AudioSpan; width: number }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const { clip, asset } = span
  const columns = Math.max(1, Math.min(maxWidth, Math.round(width)))
  useEffect(() => {
    const ctx = ref.current!.getContext('2d')!,
      { height } = ctx.canvas,
      used = clip.outUs - clip.inUs,
      length = clip.durationUs
    ctx.clearRect(0, 0, columns, height)
    ctx.fillStyle = '#9fe3c4'
    for (let x = 0; x < columns; x++) {
      const at = (n: number) => ((clip.inUs + (n / columns) * used) / asset.duration) * peaks.length
      const first = Math.floor(at(x)),
        last = Math.max(first + 1, Math.ceil(at(x + 1)))
      let peak = 0
      for (let i = first; i < last; i++) peak = Math.max(peak, peaks[i] ?? 0)
      const level = Math.min(
        1,
        (peak / 255) * clip.gain * pointGain(clip, clip.startUs + ((x + 0.5) / columns) * length),
      )
      const tall = Math.max(1, level * fadeGain(((x + 0.5) / columns) * length, length, clip) * height)
      ctx.fillRect(x, (height - tall) / 2, 1, tall)
    }
  }, [peaks, clip, asset.duration, columns])
  return <canvas ref={ref} className="waveform" width={columns} height={48} aria-hidden />
}
