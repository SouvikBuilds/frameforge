import { maxClips, maxTime } from '../../types/project'
import type { Caption } from '../speech/captions'

export const subtitleFormats = '.srt,.vtt'
export const isSubtitle = (file: File) =>
  /\.(srt|vtt)$/i.test(file.name) || file.type === 'text/vtt' || file.type === 'application/x-subrip'

/** SubRip uses a comma before milliseconds. WebVTT uses a dot and can omit the hours. */
function timestamp(value: string) {
  const match = /^(?:(\d{1,2}):)?([0-5]\d):([0-5]\d)[,.](\d{1,3})$/.exec(value)
  if (!match) return NaN
  const [, hours = '0', minutes, seconds, fraction] = match
  const whole = Number(hours) * 3600 + Number(minutes) * 60 + Number(seconds)
  return whole * 1e6 + Number(fraction!.padEnd(3, '0')) * 1000
}

/** Titles have one style per clip. Keep the words and line breaks without interpreting HTML. */
function plainText(payload: string) {
  return payload
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/?(?:b|i|u|s|font|c|v|lang|ruby|rt)(?:[.\s][^<>\n]*)?>/gi, '')
    .replace(/<(?:\d+:)?\d\d:\d\d\.\d{3}>|\{\\[^{}\n]*\}/g, '')
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&nbsp;', ' ')
    .replaceAll('&quot;', '"')
    .replaceAll('&#39;', "'")
    .replaceAll('&amp;', '&')
    .trim()
}

/** Validate the whole file before touching the project, including cues out of time order. */
export function parseSubtitles(source: string): Caption[] {
  const blocks = source
    .replace(/\r\n?/g, '\n')
    .trim()
    .split(/\n(?:[ \t]*\n)+/)
  if (!blocks[0]) throw Error('This subtitle file is empty.')
  const vtt = /^WEBVTT(?:\s|$)/.test(blocks[0]!)
  if (vtt && !blocks[0]!.includes('-->')) blocks.shift()
  const cues: Caption[] = []
  for (const block of blocks) {
    const lines = block.trim().split('\n')
    if (vtt && /^(?:NOTE(?:[ \t]|$)|STYLE$|REGION$)/.test(lines[0]!)) continue
    // An optional sequence number or WebVTT cue identifier precedes the time range.
    if (!lines[0]!.includes('-->') && (vtt || /^\d+$/.test(lines[0]!.trim()))) lines.shift()
    const range = /^(\S+)\s*-->\s*(\S+)(?:\s+.*)?$/.exec(lines.shift()?.trim() ?? '')
    const label = 'Subtitle ' + (cues.length + 1)
    if (!range) throw Error(label + ' needs a time range like 00:00:01,000 --> 00:00:03,000.')
    const startUs = timestamp(range[1]!)
    const endUs = timestamp(range[2]!)
    if (!(startUs < endUs) || endUs > maxTime)
      throw Error(label + ' needs valid times in order within 24 hours.')
    if (lines.some((line) => /^\s*\d[\d:.,]*\s*-->/.test(line)))
      throw Error('Insert a blank line between subtitles after subtitle ' + (cues.length + 1) + '.')
    const text = plainText(lines.join('\n'))
    if (!text || text.length > 2000) throw Error(label + ' needs 1 to 2,000 characters of text.')
    cues.push({ startUs, endUs, text })
    if (cues.length > maxClips) throw Error('A project can contain up to 20,000 clips.')
  }
  if (!cues.length) throw Error('No subtitles found. Choose an SRT or WebVTT file with timed text.')
  return cues.sort((a, b) => a.startUs - b.startUs)
}

export async function readSubtitles(file: File) {
  if (file.size > 5 * 1024 * 1024) throw Error('Choose a subtitle file up to 5 MB.')
  const bytes = new Uint8Array(await file.arrayBuffer())
  const bom = bytes.length >= 2 ? new DataView(bytes.buffer).getUint16(0) : 0
  const encoding = bom === 0xfffe ? 'utf-16le' : bom === 0xfeff ? 'utf-16be' : 'utf-8'
  let source: string
  try {
    source = new TextDecoder(encoding, { fatal: true }).decode(bytes)
  } catch {
    throw Error('Save the subtitle file as UTF-8 and try again.')
  }
  return parseSubtitles(source)
}
