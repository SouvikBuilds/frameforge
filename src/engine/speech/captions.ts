import { newTitle, type Title } from '../../types/project'
import type { Word } from './pieces'

export type Caption = { text: string; startUs: number; endUs: number }
const pauseUs = 600_000
const longestUs = 4_000_000
const shortestUs = 700_000
const lingerUs = 300_000
/** Groups words into short captions that break at pauses, at the end of a sentence and at the line length. */
export function captions(words: readonly Word[], maxChars: number): Caption[] {
  const groups: { words: Word[]; follows: boolean }[] = []
  const textOf = (part: readonly Word[]) => part.map((w) => w.text).join(' ')
  let open = false
  for (const word of words) {
    const last = groups.at(-1)
    const near =
      open &&
      last &&
      word.startUs - last.words.at(-1)!.endUs < pauseUs &&
      word.endUs - last.words[0]!.startUs <= longestUs
    if (near && textOf([...last.words, word]).length <= maxChars) last.words.push(word)
    else groups.push({ words: [word], follows: !!near })
    open = !/[.?!।…]["”’)]*$/.test(word.text)
  }
  // The last word of a sentence does not stay alone. It gets company from the line before.
  groups.forEach(({ words: line, follows }, i) => {
    const before = groups[i - 1]?.words
    if (!follows || line.length > 1 || !before) return
    while (before.length > line.length + 1 && textOf([before.at(-1)!, ...line]).length <= maxChars)
      line.unshift(before.pop()!)
  })
  const list = groups.map(({ words: line }): Caption => ({
    text: textOf(line),
    startUs: line[0]!.startUs,
    endUs: Math.max(...line.map((w) => w.endUs)),
  }))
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
