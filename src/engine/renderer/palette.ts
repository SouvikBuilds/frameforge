type RGB = [number, number, number]
const luma = ([r, g, b]: RGB) => 0.2126 * r + 0.7152 * g + 0.0722 * b
const distance = (a: RGB, b: RGB) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2
/** Cluster a small monitor sample deterministically and sort the five centers from dark to light. */
export function frameColors(data: Uint8ClampedArray) {
  const samples: RGB[] = []
  for (let i = 0; i < data.length; i += 4) samples.push([data[i]!, data[i + 1]!, data[i + 2]!])
  if (!samples.length) throw Error('No frame to sample.')
  const centers = [samples[0]!]
  const nearest = samples.map(() => Infinity)
  while (centers.length < 5) {
    let far = 0
    samples.forEach((rgb, i) => {
      nearest[i] = Math.min(nearest[i]!, distance(rgb, centers.at(-1)!))
      if (nearest[i]! > nearest[far]!) far = i
    })
    centers.push(samples[far]!)
  }
  for (let pass = 0; pass < 8; pass++) {
    const sums = centers.map(() => ({ r: 0, g: 0, b: 0, n: 0 }))
    for (const rgb of samples) {
      let best = 0,
        score = Infinity
      centers.forEach((center, i) => {
        const d = distance(rgb, center)
        if (d < score) {
          best = i
          score = d
        }
      })
      const sum = sums[best]!
      sum.r += rgb[0]
      sum.g += rgb[1]
      sum.b += rgb[2]
      sum.n++
    }
    sums.forEach(({ r, g, b, n }, i) => {
      if (n) centers[i] = [r / n, g / n, b / n]
    })
  }
  return centers
    .sort((a, b) => luma(a) - luma(b))
    .map((rgb) => '#' + rgb.map((n) => Math.round(n).toString(16).padStart(2, '0')).join(''))
}
export function samplePalette(canvas: HTMLCanvasElement) {
  const small = new OffscreenCanvas(96, 54).getContext('2d')!
  small.drawImage(canvas, 0, 0, 96, 54)
  return frameColors(small.getImageData(0, 0, 96, 54).data)
}
