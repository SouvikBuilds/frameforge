import { describe, expect, it } from 'vitest'
import { parseQuotes, quoteTitle, searchQuotes, topicsOf } from '../engine/media/quotes'
import { wrap } from '../engine/renderer/title'
import { addTitle, compile } from '../engine/timeline'
import { newProject, readProject } from '../types/project'

const quote = (content: string, author = 'Someone', tags = ['Wisdom']) => ({ content, author, tags })
describe('quotes', () => {
  it('checks the download and drops duplicates', () => {
    expect(parseQuotes([{ _id: 1, ...quote('One') }, quote('One'), quote('Two')])).toHaveLength(2)
    expect(() => parseQuotes({ quotes: [] })).toThrow()
    expect(() => parseQuotes([{ content: 'x' }])).toThrow()
  })
  it('searches text and author within a topic', () => {
    const list = [quote('Begin again', 'Rumi'), quote('Begin now', 'Laozi', ['Life'])]
    expect(searchQuotes(list, 'begin RUMI', '')).toEqual([list[0]])
    expect(searchQuotes(list, 'begin', 'Life')).toEqual([list[1]])
    expect(topicsOf([...Array(10).fill(list[1]), list[0]])).toEqual(['Life'])
  })
  it.each([16 / 9, 1, 9 / 16])('keeps the longest quote inside a picture of aspect %f', (aspect) => {
    const q = quote('motivation '.repeat(39).trim())
    const { size, text } = quoteTitle(q, aspect)
    const lines = wrap(text, 0.9 * aspect, (s) => s.length * 0.52 * size)
    expect(lines.length * 1.2 * size).toBeLessThan(0.9)
    expect(quoteTitle(quote('Begin again'), aspect).size).toBe(0.075)
  })
  it('becomes a valid title that lasts long enough to read', () => {
    const p = newProject()
    addTitle(p, 0, undefined, quoteTitle(quote('word '.repeat(25).trim()), 1))
    expect(compile(readProject(p)).total).toBe(11e6)
  })
})
