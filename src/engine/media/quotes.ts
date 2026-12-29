import { z } from 'zod'

/**
 * Quotable's public collection, at a fixed revision. It has no license of its own, so it is not shipped with
 * the editor. It is read when the user opens the quote picker, and nothing about the project is sent.
 */
const url =
  'https://raw.githubusercontent.com/quotable-io/data/20037e8161167d25e971d2dcfe1ee0398eb8eb89/data/quotes.json'
const schema = z
  .array(
    z.object({
      content: z.string().trim().min(1).max(1000),
      author: z.string().trim().min(1).max(200),
      tags: z.array(z.string()),
    }),
  )
  .min(1)
export type Quote = z.infer<typeof schema>[number]
export function parseQuotes(value: unknown) {
  const seen = new Set<string>()
  return schema.parse(value).filter((q) => !seen.has(q.content) && seen.add(q.content))
}
const first = ['Motivational', 'Inspirational', 'Success', 'Life']
/** Topics with enough quotes to browse: the ones most used on videos, then by number of quotes. */
export function topicsOf(quotes: readonly Quote[]) {
  const counts = new Map<string, number>()
  for (const tag of quotes.flatMap((q) => q.tags)) counts.set(tag, (counts.get(tag) ?? 0) + 1)
  return [...counts]
    .filter(([, n]) => n >= 10)
    .sort((a, b) => Number(first.includes(b[0])) - Number(first.includes(a[0])) || b[1] - a[1])
    .map(([tag]) => tag)
}
export function searchQuotes(quotes: readonly Quote[], text: string, topic: string) {
  const words = text.toLowerCase().split(/\s+/).filter(Boolean)
  return quotes.filter((q) => {
    const all = (q.content + ' ' + q.author).toLowerCase()
    return (!topic || q.tags.includes(topic)) && words.every((w) => all.includes(w))
  })
}
let cache: Quote[] | null = null
export async function loadQuotes() {
  if (cache) return cache
  let value: unknown
  try {
    const response = await fetch(url, {
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      signal: AbortSignal.timeout(15000),
    })
    if (!response.ok) throw Error(String(response.status))
    value = await response.json()
  } catch {
    throw Error('Quotes could not be downloaded. Check your internet connection and try again.')
  }
  return (cache = parseQuotes(value))
}
const share = 0.7
/** A quote as a title: sized to stay inside the picture, and shown long enough to read. */
export function quoteTitle({ content, author }: Quote, aspect: number) {
  const text = '“' + content + '”\n— ' + author
  let size = 0.075
  // Average glyph width and line height of the font, in units of its size.
  const height = () => (Math.ceil((content.length * 0.56 * size) / (0.9 * aspect)) + 2) * 1.2 * size
  while (size > 0.02 && height() > share) size -= 0.0025
  const words = content.split(/\s+/).length
  return {
    text,
    size,
    font: 'playfair' as const,
    shadow: 0.6,
    durationUs: Math.max(4, Math.ceil(words / 2.5) + 1) * 1e6,
  }
}
