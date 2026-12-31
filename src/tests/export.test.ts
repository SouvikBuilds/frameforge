import { describe, expect, it } from 'vitest'
import { bitrateMbps, exportSizes, recommendedBitrate, resolutionLabel } from '../engine/export/options'
import { newProject } from '../types/project'

describe('export resolution', () => {
  it.each([
    [1920, 1080, 3840, 2160],
    [1080, 1920, 2160, 3840],
    [1080, 1350, 2160, 2700],
    [1080, 1080, 2160, 2160],
  ])('offers a larger render for a saved %i × %i sequence without changing it', (width, height, w, h) => {
    const canvas = { ...newProject().canvas, width, height, fps: 24 }
    const sizes = exportSizes(Object.freeze(canvas))
    expect(sizes).toEqual([canvas, { ...canvas, width: w, height: h }])
    expect(resolutionLabel(sizes[1]!).includes('4K UHD')).toBe(Math.max(w, h) === 3840)
  })
  it('keeps a 4K sequence as the default and allows a Full HD copy', () => {
    const canvas = { ...newProject().canvas, width: 3840, height: 2160 }
    expect(exportSizes(canvas).map(resolutionLabel)).toEqual([
      '4K UHD · 3840 × 2160',
      'Full HD · 1920 × 1080',
    ])
  })
  it.each([
    [1920, 1080, 30, 6],
    [2560, 1440, 30, 16],
    [3840, 2160, 24, 45],
    [2160, 3840, 60, 60],
  ])('offers an appropriate default for %i × %i at %i fps', (width, height, fps, mbps) => {
    const rate = recommendedBitrate({ ...newProject().canvas, width, height, fps })
    expect(rate).toBe(mbps * 1e6)
    expect(bitrateMbps).toContain(rate / 1e6)
  })
})
