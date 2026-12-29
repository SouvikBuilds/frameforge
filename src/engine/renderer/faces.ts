import type { FontFile } from '../../config/fonts'

/** Makes fonts available to canvases of this page or worker. */
export async function addFaces(target: FontFaceSet, files: readonly FontFile[]) {
  await Promise.all(
    files.map(async ({ family, weight, data }) => {
      target.add(await new FontFace(family, data, { weight: String(weight) }).load())
    }),
  )
}
