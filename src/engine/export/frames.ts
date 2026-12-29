import { CanvasSink } from 'mediabunny'
import type { OpenAsset } from '../audio/parts'
import { shownAt, titleAt, type Drawable } from '../renderer/compose'
import { frameUs, sampleTime, sourceAt, type MediaSpan, type Timeline } from '../timeline'

function* sourceTimes(span: Omit<MediaSpan, 'kind'>, frame: number, fps: number) {
  for (let i = frame; frameUs(i, fps) < span.to; i++)
    yield sampleTime(sourceAt(span.clip, frameUs(i, fps)), span.sourceOut, span.asset.firstUs)
}
// Frames of one clip on consecutive output frames. The pool of two canvases bounds decoded memory.
async function* spanFrames(span: Omit<MediaSpan, 'kind'>, open: OpenAsset, frame: number, fps: number) {
  const input = open(span.asset.id)
  try {
    const track = await input.getPrimaryVideoTrack()
    if (!track) throw Error('Video unavailable in ' + span.asset.name)
    const sink = new CanvasSink(track, { poolSize: 2, alpha: await track.canBeTransparent() })
    for await (const image of sink.canvasesAtTimestamps(sourceTimes(span, frame, fps))) {
      if (!image) throw Error('Missing frame in ' + span.asset.name)
      yield image.canvas
    }
  } finally {
    input.dispose()
  }
}
/** Reads the layers of consecutive frames. Each clip on screen keeps one decoder open. */
export function frameReader(timeline: Timeline, openAsset: OpenAsset, fps: number) {
  type Span = Omit<MediaSpan, 'kind'>
  const open = new Map<string, { span: Span; frames: ReturnType<typeof spanFrames> }>()
  const reader = {
    /** The file that was read last, for messages. */
    current: '',
    async layers(frame: number): Promise<Drawable[]> {
      const t = frameUs(frame, fps)
      for (const [id, { span, frames }] of open)
        if (span.to <= t) {
          open.delete(id)
          await frames.return(undefined)
        }
      const picture = async (span: Span) => {
        const { clip, asset } = span
        reader.current = asset.name
        let source = open.get(clip.id)
        if (!source) {
          source = { span, frames: spanFrames(span, openAsset, frame, fps) }
          open.set(clip.id, source)
        }
        const next = await source.frames.next()
        if (next.done) throw Error('No frame at ' + (frame / fps).toFixed(3) + ' s.')
        return shownAt(next.value, clip, t)
      }
      const layers: Drawable[] = []
      for (const layer of timeline.layers(t)) {
        if (layer.kind === 'title') layers.push(titleAt(layer.clip, t))
        else if (layer.kind === 'dissolve') {
          const outgoing = await picture(layer.outgoing),
            incoming = await picture(layer)
          layers.push({ outgoing, incoming, progress: layer.progress, kind: layer.transition })
        } else layers.push(await picture(layer))
      }
      return layers
    },
    async close() {
      for (const { frames } of open.values()) await frames.return(undefined).catch(() => undefined)
    },
  }
  return reader
}
