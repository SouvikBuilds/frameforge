import { newTitle, type Title } from '../../types/project'
import type { Word } from './pieces'

export type Caption = { text: string; startUs: number; endUs: number }
const pauseUs = 600_000
const longestUs = 4_000_000
const shortestUs = 700_000
const lingerUs = 300_000
/** Groups words into short captions that break at pauses, at the end of a sentence and at the line length. */
export function captions(words: readonly Word[], maxChars: number): Caption[] {
  const list: Caption[] = []
  let open = false
  for (const word of words) {
    const last = list.at(-1)
    if (
      open &&
      last &&
      word.startUs - last.endUs < pauseUs &&
      word.endUs - last.startUs <= longestUs &&
      last.text.length + 1 + word.text.length <= maxChars
    ) {
      last.text += ' ' + word.text
      last.endUs = Math.max(last.endUs, word.endUs)
    } else list.push({ ...word })
    open = !/[.?!।…]["”’)]*$/.test(word.text)
  }
  // Stay a little longer for reading, but never into the next caption.
  return list
    .map((c, i) => {
      const startUs = Math.max(c.startUs, 0)
      const wanted = Math.max(c.endUs + lingerUs, startUs + shortestUs)
      return { ...c, startUs, endUs: Math.min(wanted, list[i + 1]?.startUs ?? wanted) }
    })
    .filter((c) => c.endUs > c.startUs)
}
/** Look of new subtitles, and how many characters fit on one line. */
export function captionStyle(aspect: number, bengali: boolean) {
  const size = aspect >= 1 ? 0.06 : 0.035
  const still = { type: 'none' as const, us: 0 }
  const title: Title = {
    ...newTitle(),
    font: bengali ? 'hind' : 'montserrat',
    size,
    y: aspect >= 1 ? 0.38 : 0.28,
    outline: 0.06,
    shadow: 0.7,
    enter: still,
    exit: still,
  }
  return { title, maxChars: Math.min(42, Math.floor((0.9 * aspect) / (0.62 * size))) }
}
