import anton from '@fontsource/anton/files/anton-latin-400-normal.woff2?url'
import antonExt from '@fontsource/anton/files/anton-latin-ext-400-normal.woff2?url'
import hindBengali from '@fontsource/hind-siliguri/files/hind-siliguri-bengali-700-normal.woff2?url'
import hind from '@fontsource/hind-siliguri/files/hind-siliguri-latin-700-normal.woff2?url'
import hindExt from '@fontsource/hind-siliguri/files/hind-siliguri-latin-ext-700-normal.woff2?url'
import montserrat from '@fontsource/montserrat/files/montserrat-latin-700-normal.woff2?url'
import montserratExt from '@fontsource/montserrat/files/montserrat-latin-ext-700-normal.woff2?url'
import playfair from '@fontsource/playfair-display/files/playfair-display-latin-700-normal.woff2?url'
import playfairExt from '@fontsource/playfair-display/files/playfair-display-latin-ext-700-normal.woff2?url'
import { fonts, type FontFile } from '../../config/fonts'
import type { Project } from '../../types/project'
import { addFaces } from '../renderer/faces'

const sources: [family: string, weight: number, url: string][] = [
  ['FF Montserrat', 700, montserrat],
  ['FF Montserrat Ext', 700, montserratExt],
  ['FF Playfair', 700, playfair],
  ['FF Playfair Ext', 700, playfairExt],
  ['FF Anton', 400, anton],
  ['FF Anton Ext', 400, antonExt],
  ['FF Hind Bengali', 700, hindBengali],
  ['FF Hind', 700, hind],
  ['FF Hind Ext', 700, hindExt],
]
let files: FontFile[] | null = null
/** Loads the fonts that ship with the editor. Call it before the first title is drawn. */
export async function loadFonts() {
  const read = await Promise.all(
    sources.map(async ([family, weight, url]) => {
      const response = await fetch(url)
      if (!response.ok) throw Error('Font unavailable: ' + family)
      return { family, weight, data: await response.arrayBuffer() }
    }),
  )
  await addFaces(document.fonts, read)
  files = read
}
/** Fonts for the export worker. Fails rather than exporting a title in another font than expected. */
export function exportFonts(p: Project) {
  const used = p.sequence.tracks.some(
    (t) => t.type === 'title' && t.visible && t.clips.some((c) => fonts[c.title.font].bundled),
  )
  if (!used) return []
  if (!files) throw Error('Title fonts did not load. Reload the editor before exporting.')
  return files
}
