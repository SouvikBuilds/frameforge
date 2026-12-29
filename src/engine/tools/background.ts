import { AutoModel, Tensor } from '@huggingface/transformers'
import type { Change } from './copy'
import type { Report } from './job'
import { prepareModels } from './models'

/** Separates people from what is behind them. Apache-2.0, at a fixed revision. */
export const portrait = {
  model: 'Xenova/modnet',
  revision: 'fa2fa546052fba4c08921230a26cc69a333fca12',
  megabytes: 50,
}
const short = 512
const grid = (n: number) => Math.max(32, 32 * Math.round(n / 32))
/** Returns a change that makes everything except people transparent. */
export async function cutout(report: Report): Promise<Change> {
  report('download', 0)
  await prepareModels(portrait.megabytes, report)
  const webgpu = 'gpu' in navigator && !!(await navigator.gpu.requestAdapter().catch(() => null))
  const { model: name, revision } = portrait
  const model = await AutoModel.from_pretrained(name, {
    revision,
    dtype: 'fp32',
    device: webgpu ? 'webgpu' : 'wasm',
    // In its usual layout, onnxruntime 1.31 computes this model wrongly on the graphics card and leaves
    // holes in faces. This layout gives exactly the result of the processor.
    ...(webgpu && {
      session_options: { executionProviders: [{ name: 'webgpu', preferredLayout: 'NCHW' as const }] },
    }),
  })
  const small = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true })!
  const matte = new OffscreenCanvas(1, 1).getContext('2d')!
  let before: Float32Array | null = null
  return async (ctx, image) => {
    const { width, height } = ctx.canvas
    const fit = short / Math.min(width, height),
      w = Math.min(1024, grid(width * fit)),
      h = Math.min(1024, grid(height * fit))
    if (small.canvas.width !== w || small.canvas.height !== h) {
      Object.assign(small.canvas, { width: w, height: h })
      Object.assign(matte.canvas, { width: w, height: h })
      before = null
    }
    small.drawImage(image, 0, 0, w, h)
    const { data } = small.getImageData(0, 0, w, h)
    const count = w * h,
      values = new Float32Array(3 * count)
    for (let i = 0; i < count; i++)
      for (let c = 0; c < 3; c++) values[c * count + i] = data[4 * i + c]! / 127.5 - 1
    const input = new Tensor('float32', values, [1, 3, h, w])
    const { output } = (await model({ input })) as { output: Tensor }
    const alpha = output.data as Float32Array
    const mask = new ImageData(w, h)
    const now = new Float32Array(count)
    for (let i = 0; i < count; i++) {
      // A little of the frame before calms edges that flicker. Real movement changes far more than that.
      const steady = before && Math.abs(before[i]! - alpha[i]!) < 0.25 ? 0.4 : 0
      now[i] = alpha[i]! * (1 - steady) + (before?.[i] ?? 0) * steady
      mask.data[4 * i + 3] = Math.round(255 * Math.min(1, Math.max(0, (now[i]! - 0.05) / 0.9)))
    }
    before = now
    output.dispose()
    input.dispose()
    matte.putImageData(mask, 0, 0)
    ctx.globalCompositeOperation = 'destination-in'
    ctx.drawImage(matte.canvas, 0, 0, width, height)
    ctx.globalCompositeOperation = 'source-over'
  }
}
