import { palettes } from '../../config/palettes'

/** Pictures and color tables by asset ID. The page and the export worker each fill their own. */
export const pictures = new Map<string, ImageBitmap>()
export const tables = new Map<string, Table>()
/** Red changes fastest. Keep fractional RGBA values through 3D interpolation. */
export type Table = { size: number; data: Float32Array }

/** Reads a 3D table in the .cube format. */
export function parseCube(text: string): Table {
  let size = 0
  const values: number[] = [],
    low = [0, 0, 0],
    high = [1, 1, 1]
  for (const raw of text.split(/\r\n|\r|\n/)) {
    const line = raw.replace(/#.*/, '').trim()
    if (!line || line.startsWith('TITLE')) continue
    const parts = line.split(/\s+/)
    if (/^[-+.\d]/.test(line)) {
      if (parts.length !== 3) throw Error('A line of this color table is damaged.')
      values.push(...parts.map(Number))
    } else if (parts[0] === 'LUT_3D_SIZE') size = Number(parts[1])
    else if (parts[0] === 'LUT_1D_SIZE') throw Error('Only 3D color tables are supported.')
    else if (parts[0] === 'DOMAIN_MIN') low.splice(0, 3, ...parts.slice(1, 4).map(Number))
    else if (parts[0] === 'DOMAIN_MAX') high.splice(0, 3, ...parts.slice(1, 4).map(Number))
  }
  if (!Number.isInteger(size) || size < 2 || size > 65) throw Error('This color table has no usable size.')
  if (values.length !== 3 * size ** 3 || values.some((v) => !Number.isFinite(v)))
    throw Error('This color table is incomplete.')
  if (low.length !== 3 || high.length !== 3 || low.some((v) => v !== 0) || high.some((v) => v !== 1))
    throw Error('Color tables for camera log input ranges are not supported.')
  const data = new Float32Array(4 * size ** 3).fill(1)
  values.forEach((v, i) => {
    data[4 * Math.floor(i / 3) + (i % 3)] = Math.min(1, Math.max(0, v))
  })
  return { size, data }
}
type Color = [number, number, number]
const mix = (a: number, b: number, n: number) => a + (b - a) * n
const luma = ([r, g, b]: Color) => 0.2126 * r + 0.7152 * g + 0.0722 * b
const curve = (v: number, amount: number) => mix(v, v * v * (3 - 2 * v), amount)
/** Tints the dark parts with one color and the bright parts with another. */
const split = (c: Color, dark: Color, bright: Color, amount: number) => {
  const y = luma(c)
  return c.map((v, i) => v + amount * mix(dark[i]!, bright[i]!, y)) as Color
}
const saturate = (c: Color, amount: number) => c.map((v) => mix(luma(c), v, amount)) as Color
function gradient(stops: readonly string[]) {
  const rgb = stops.map((hex) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255))
  return (c: Color) => {
    const at = luma(c) * (rgb.length - 1)
    const i = Math.min(Math.floor(at), rgb.length - 2)
    return rgb[i]!.map((v, k) => mix(v, rgb[i + 1]![k]!, at - i)) as Color
  }
}
/** Styles that ship with the editor. They are formulas, so no files or licenses are involved. */
export const styles: Record<string, { name: string; apply: (c: Color) => Color }> = {
  ...Object.fromEntries(
    palettes.map(({ id, name, stops }) => ['style:' + id, { name, apply: gradient(stops) }]),
  ),
  'style:teal-orange': {
    name: 'Teal & orange',
    apply: (c) => split(c.map((v) => curve(v, 0.35)) as Color, [-0.08, 0.03, 0.08], [0.1, 0.02, -0.1], 1),
  },
  'style:golden-hour': {
    name: 'Golden hour',
    apply: (c) => split(saturate(c, 1.1), [0.03, 0, -0.03], [0.09, 0.04, -0.12], 1),
  },
  'style:moody': {
    name: 'Moody',
    apply: (c) =>
      split(saturate(c.map((v) => curve(v * 0.9, 0.5)) as Color, 0.7), [-0.02, 0.02, 0.03], [0, 0, -0.03], 1),
  },
  'style:old-film': {
    name: 'Old film',
    apply: (c) =>
      split(
        saturate(c.map((v) => 0.07 + 0.86 * curve(v, 0.2)) as Color, 0.75),
        [0.04, 0.01, 0.02],
        [0.05, 0.03, -0.09],
        1,
      ),
  },
  'style:night-blue': {
    name: 'Night blue',
    apply: (c) => split(saturate(c.map((v) => v * 0.78) as Color, 0.6), [-0.03, 0, 0.1], [-0.06, 0, 0.08], 1),
  },
  'style:pastel': {
    name: 'Pastel',
    apply: (c) => saturate(c.map((v) => 0.12 + 0.88 * v ** 0.85) as Color, 0.8),
  },
  'style:silver': {
    name: 'Silver',
    apply: (c) =>
      split(saturate(c.map((v) => curve(v, 0.6)) as Color, 0.12), [0, 0.005, 0.02], [0, 0, 0.01], 1),
  },
}
function build(id: string): Table | undefined {
  const style = styles[id]
  if (!style) return
  const size = 25,
    data = new Float32Array(4 * size ** 3).fill(1)
  for (let i = 0; i < size ** 3; i++) {
    const at = [i % size, Math.floor(i / size) % size, Math.floor(i / size ** 2)]
    style
      .apply(at.map((n) => n / (size - 1)) as Color)
      .forEach((v, k) => (data[4 * i + k] = Math.min(1, Math.max(0, v))))
  }
  return { size, data }
}
export function tableOf(id: string) {
  const found = tables.get(id) ?? build(id)
  if (found) tables.set(id, found)
  return found
}
/** Loads the bytes of a picture or color table. */
export async function loadResource(id: string, kind: string, file: Blob | ArrayBuffer) {
  if (kind === 'image') {
    const picture = await createImageBitmap(file instanceof ArrayBuffer ? new Blob([file]) : file)
    pictures.get(id)?.close()
    pictures.set(id, picture)
  } else if (kind === 'lut')
    tables.set(
      id,
      parseCube(file instanceof ArrayBuffer ? new TextDecoder().decode(file) : await file.text()),
    )
}
