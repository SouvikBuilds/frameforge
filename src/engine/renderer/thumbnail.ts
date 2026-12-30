import type { Look, VideoEffect } from '../../types/project'
import { grade } from './grade'

// A small reference with highlights, deep shadows and fine edges for browsing without a selection.
let reference: OffscreenCanvas | undefined
function sample() {
  if (reference) return reference
  const canvas = new OffscreenCanvas(320, 180)
  const ctx = canvas.getContext('2d')!
  const sky = ctx.createLinearGradient(0, 0, 0, 135)
  sky.addColorStop(0, '#354888')
  sky.addColorStop(0.5, '#be7496')
  sky.addColorStop(1, '#ffc373')
  ctx.fillStyle = sky
  ctx.fillRect(0, 0, 320, 180)
  ctx.fillStyle = '#fff2bf'
  ctx.beginPath()
  ctx.arc(92, 86, 35, 0, 2 * Math.PI)
  ctx.fill()
  const ridge = (color: string, path: string) => {
    ctx.fillStyle = color
    ctx.fill(new Path2D(path + ' L320 180 L0 180 Z'))
  }
  ridge('#905474', 'M0 96 L23 84 L64 117 L144 75 L170 94 L233 46 L320 94')
  ridge('#514673', 'M0 70 L36 95 L71 108 L120 128 L209 87 L231 99 L301 58 L320 69')
  ridge('#212949', 'M0 100 L55 131 L179 155 L266 116 L320 107')
  ctx.fillStyle = '#5595a7'
  ctx.fillRect(0, 153, 320, 27)
  ctx.fillStyle = '#ffd788'
  for (let i = 0; i < 5; i++) ctx.fillRect(57 + 7 * i, 154 + 5 * i, 72 - 12 * i, 2)
  ridge('#0f1a30', 'M0 127 L55 157 L150 180 L188 180 L320 132')
  reference = canvas
  return canvas
}

/** Paint once per poster change, never on each playback frame. */
export function paintThumbnail(
  canvas: HTMLCanvasElement,
  poster: string | undefined,
  look: Look,
  effect: VideoEffect | null,
  fail: () => void,
) {
  const render = (source: OffscreenCanvas | HTMLImageElement) => {
    try {
      const ctx = canvas.getContext('2d')!
      ctx.drawImage(
        grade(source, source.width, source.height, look, effect),
        0,
        0,
        canvas.width,
        canvas.height,
      )
    } catch {
      fail()
    }
  }
  if (!poster) {
    render(sample())
    return
  }
  const image = new Image()
  image.onload = () => render(image)
  image.onerror = () => render(sample())
  image.src = poster
  return () => {
    image.onload = image.onerror = null
  }
}
