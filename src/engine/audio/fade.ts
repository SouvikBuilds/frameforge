export type Fades = { fadeInUs: number; fadeOutUs: number }
/** Linear fade level inside a clip. Fades longer than the clip shrink together. Shared by preview and export. */
export function fadeGain(localUs: number, durationUs: number, { fadeInUs, fadeOutUs }: Fades) {
  const fit = Math.min(1, durationUs / Math.max(1, fadeInUs + fadeOutUs))
  const rise = fadeInUs ? localUs / (fadeInUs * fit) : 1,
    fall = fadeOutUs ? (durationUs - localUs) / (fadeOutUs * fit) : 1
  return Math.max(0, Math.min(1, rise, fall))
}
