import { openInput } from '../decoder/input'
import { frameReader } from '../export/frames'
import { relayFor } from '../export/relay'
import { compose } from '../renderer/compose'
import { compile, frameUs } from '../timeline'
import type { PathPoint, Report, ToolJob } from './job'
import { anchor, find, greyOf, patchAt } from './match'

const wide = 480
const radius = 14
/** Follows what is at a point of the finished picture, so the result fits clips that are moved or cropped. */
export async function follow(job: Extract<ToolJob, { task: 'follow' }>, report: Report) {
  const { project, from, to } = job
  const { fps, width, height } = project.canvas
  // Titles would hide what they are meant to follow. Color tables do not matter in grey.
  const tracks = project.sequence.tracks
    .filter((t) => t.type === 'video')
    .map((t) => ({ ...t, clips: t.clips.map((c) => ({ ...c, look: { ...c.look, lut: null } })) }))
  const timeline = compile({ ...project, sequence: { ...project.sequence, tracks } })
  const relay = await relayFor(job.files, job.reader)
  const reader = frameReader(timeline, (id) => openInput(job.files[id]!, relay?.(id)), fps)
  const ctx = new OffscreenCanvas(wide, Math.max(2, Math.round((wide * height) / width))).getContext('2d', {
    alpha: false,
    willReadFrequently: true,
  })!
  const { canvas } = ctx
  let x = job.x * canvas.width,
    y = job.y * canvas.height
  const start = { x, y }
  let speed = { x: 0, y: 0 },
    misses = 0
  let original: ReturnType<typeof patchAt> = null,
    recent: ReturnType<typeof patchAt> = null
  const path: PathPoint[] = []
  try {
    const first = Math.round((from * fps) / 1e6),
      last = Math.min(Math.round((Math.min(to, timeline.total) * fps) / 1e6), first + 60 * 60 * fps)
    for (let frame = first; frame < last; frame++) {
      compose(ctx, await reader.layers(frame), project.canvas)
      const grey = greyOf(ctx)
      if (!original) {
        const spot = anchor(grey, x, y, radius)
        if (!spot) throw Error('There is nothing to follow at that point. Choose a spot with more detail.')
        // Only movement counts, so it does not matter that the spot is a little beside the click.
        x = start.x = spot.x
        y = start.y = spot.y
        original = recent = patchAt(grey, x, y, radius)!
      } else {
        // The first look prevents drift. The latest look copes with turning and light.
        const around = [x + speed.x, y + speed.y] as const
        const options = [original, recent!].map((patch) => find(grey, patch, ...around, 22))
        const found = options[0]!.score > 0.75 ? options[0]! : options[1]!
        if (found.score < 0.55) {
          if (++misses > fps / 3) return { path: path.slice(0, -misses + 1), lost: true }
        } else {
          misses = 0
          speed = { x: 0.6 * speed.x + 0.4 * (found.x - x), y: 0.6 * speed.y + 0.4 * (found.y - y) }
          x = found.x
          y = found.y
          recent = patchAt(grey, Math.round(x), Math.round(y), radius) ?? recent
        }
      }
      path.push({
        t: frameUs(frame, fps),
        x: (x - start.x) / canvas.width,
        y: (y - start.y) / canvas.height,
      })
      report('look', (frame - first) / Math.max(1, last - first))
    }
    return { path, lost: false }
  } finally {
    await reader.close()
  }
}
