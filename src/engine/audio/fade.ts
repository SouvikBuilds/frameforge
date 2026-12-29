import { pointGain, type SourceSpan } from '../timeline'
export type Fades = { fadeInUs: number; fadeOutUs: number }
/** Linear fade level inside a clip. Fades longer than the clip shrink together. Shared by preview and export. */
export function fadeGain(localUs: number, durationUs: number, { fadeInUs, fadeOutUs }: Fades) {
  const fit = Math.min(1, durationUs / Math.max(1, fadeInUs + fadeOutUs))
  const rise = fadeInUs ? localUs / (fadeInUs * fit) : 1,
    fall = fadeOutUs ? (durationUs - localUs) / (fadeOutUs * fit) : 1
  return Math.max(0, Math.min(1, rise, fall))
}
/** Level of a clip at a timeline time, from its volume, volume points and fades or cross-dissolves. */
export function levelAt(span: SourceSpan, t: number) {
  const fades = span.kind === 'audio' ? span.clip : { fadeInUs: 2 * span.lead, fadeOutUs: 2 * span.tail }
  return span.clip.gain * pointGain(span.clip, t) * fadeGain(t - span.from, span.to - span.from, fades)
}
