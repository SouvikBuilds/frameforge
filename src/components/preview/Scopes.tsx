import { useEffect, useRef, type RefObject } from 'react'

const [W, H] = [192, 108]
const tints = [
  [255, 80, 80],
  [80, 235, 100],
  [90, 140, 255],
]
const size = { width: 256, height: 128 }
/** Brightness of each color from left to right, and the direction and strength of the colors. */
export function Scopes({ picture }: { picture: RefObject<HTMLCanvasElement | null> }) {
  const parade = useRef<HTMLCanvasElement>(null),
    wheel = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const small = new OffscreenCanvas(W, H).getContext('2d', { willReadFrequently: true })!
    const draw = () => {
      const source = picture.current,
        a = parade.current?.getContext('2d'),
        b = wheel.current?.getContext('2d')
      if (!source || !a || !b) return
      small.drawImage(source, 0, 0, W, H)
      const { data } = small.getImageData(0, 0, W, H)
      const rgb = a.createImageData(size.width, size.height),
        colors = b.createImageData(size.height, size.height)
      const third = Math.floor(size.width / 3),
        half = size.height / 2
      // Each channel has a limit, so crowded places get brighter but keep their color.
      const light = (image: ImageData, x: number, y: number, add: number[], limit: number[]) => {
        const i = 4 * (Math.round(y) * image.width + Math.round(x))
        for (let c = 0; c < 3; c++) image.data[i + c] = Math.min(limit[c]!, image.data[i + c]! + add[c]!)
        image.data[i + 3] = 255
      }
      for (let i = 0; i < W * H; i++) {
        const [r, g, bl] = [data[4 * i]!, data[4 * i + 1]!, data[4 * i + 2]!]
        const x = ((i % W) / W) * (third - 2)
        ;[r, g, bl].forEach((v, c) =>
          light(
            rgb,
            c * third + x,
            (size.height - 1) * (1 - v / 255),
            tints[c]!.map((n) => n / 5),
            tints[c]!,
          ),
        )
        const y = 0.2126 * r + 0.7152 * g + 0.0722 * bl
        const u = (bl - y) / 1.8556,
          v = (r - y) / 1.5748
        const own = [r, g, bl].map((n) => 60 + 0.75 * n)
        light(
          colors,
          half + (u / 128) * (half - 1),
          half - (v / 128) * (half - 1),
          own.map((n) => n / 5),
          own,
        )
      }
      a.putImageData(rgb, 0, 0)
      b.putImageData(colors, 0, 0)
      b.strokeStyle = '#ffffff30'
      b.beginPath()
      b.arc(half, half, half - 1, 0, 2 * Math.PI)
      b.moveTo(half, 0)
      b.lineTo(half, size.height)
      b.moveTo(0, half)
      b.lineTo(size.height, half)
      b.stroke()
    }
    draw()
    const timer = setInterval(draw, 120)
    return () => clearInterval(timer)
  }, [picture])
  return (
    <div className="scopes">
      <canvas ref={parade} {...size} aria-label="Red, green and blue levels" />
      <canvas
        ref={wheel}
        width={size.height}
        height={size.height}
        aria-label="Color direction and strength"
      />
    </div>
  )
}
