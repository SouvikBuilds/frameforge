import type { BlendMode, Key, Look, SteadyMotion, Transition, VideoEffect } from '../types/project'

const plain: Look = {
  brightness: 0,
  contrast: 0,
  saturation: 0,
  warmth: 0,
  fade: 0,
  vignette: 0,
  lut: null,
  lutAmount: 1,
}
export const newLook = (): Look => ({ ...plain })
/** Filters are starting points. They only set the sliders, so every value stays editable. */
export const looks: Record<string, Look> = {
  None: plain,
  Vivid: { ...plain, contrast: 0.12, saturation: 0.35 },
  Warm: { ...plain, brightness: 0.05, saturation: 0.1, warmth: 0.45 },
  Cool: { ...plain, contrast: 0.05, saturation: -0.1, warmth: -0.45 },
  Cinematic: { ...plain, brightness: -0.1, contrast: 0.2, saturation: -0.15, warmth: 0.15, vignette: 0.45 },
  Faded: { ...plain, contrast: -0.1, saturation: -0.25, warmth: 0.1, fade: 0.6 },
  'Black & white': { ...plain, contrast: 0.15, saturation: -1 },
  Honey: { ...plain, brightness: 0.08, saturation: 0.25, warmth: 0.65, fade: 0.18 },
  Glacier: { ...plain, contrast: 0.18, saturation: -0.28, warmth: -0.62, vignette: 0.22 },
  Noir: { ...plain, brightness: -0.18, contrast: 0.55, saturation: -1, vignette: 0.58 },
  'Soft light': { ...plain, brightness: 0.24, contrast: -0.24, saturation: -0.12, fade: 0.23 },
  'Sun bleach': { ...plain, brightness: 0.24, contrast: 0.15, warmth: 0.32, saturation: -0.35, fade: 0.44 },
  'Night drive': {
    ...plain,
    brightness: -0.4,
    contrast: 0.32,
    saturation: 0.38,
    warmth: -0.38,
    vignette: 0.5,
  },
  'Dark for text': { ...plain, brightness: -0.8, saturation: -0.2, vignette: 0.4 },
}
export function filterTones(name: string) {
  const { brightness, contrast, saturation, warmth, fade, vignette } = looks[name]!
  return { brightness, contrast, saturation, warmth, fade, vignette }
}
const pose = (scale: number, x = 0, y = 0) => ({ scale, x, y })
type Moves = Record<string, SteadyMotion>
/** Pans start enlarged, so a picture that fills the canvas never shows its edge. */
export const clipMoves: Moves = {
  'Zoom in': { from: pose(1), to: pose(1.2) },
  'Zoom out': { from: pose(1.2), to: pose(1) },
  'Pan left': { from: pose(1.2, 0.08), to: pose(1.2, -0.08) },
  'Pan right': { from: pose(1.2, -0.08), to: pose(1.2, 0.08) },
  'Pan up': { from: pose(1.2, 0, 0.08), to: pose(1.2, 0, -0.08) },
}
export const titleMoves: Moves = {
  'Zoom in': { from: pose(1), to: pose(1.12) },
  'Zoom out': { from: pose(1.12), to: pose(1) },
  'Drift up': { from: pose(1, 0, 0.03), to: pose(1, 0, -0.03) },
  'Drift left': { from: pose(1, 0.03), to: pose(1, -0.03) },
  'Drift right': { from: pose(1, -0.03), to: pose(1, 0.03) },
}
export const transitionNames: Record<Transition, string> = {
  dissolve: 'Cross-dissolve',
  black: 'Fade through black',
  white: 'Flash through white',
  wipe: 'Wipe',
  push: 'Push',
  zoom: 'Zoom',
  circle: 'Circle reveal',
  blinds: 'Blinds',
  split: 'Center split',
  diagonal: 'Diagonal wipe',
}
export const effectNames: Record<VideoEffect['kind'], string> = {
  pixelate: 'Pixelate',
  'split-rgb': 'RGB split',
  grain: 'Film grain',
  mirror: 'Mirror',
  'soft-focus': 'Soft focus',
}
export const blendNames: Record<BlendMode, string> = {
  normal: 'Normal',
  multiply: 'Multiply',
  screen: 'Screen',
  overlay: 'Overlay',
  'soft-light': 'Soft light',
  darken: 'Darken',
  lighten: 'Lighten',
  difference: 'Difference',
}
export const easeNames: Record<Key['ease'], string> = {
  smooth: 'Smooth',
  linear: 'Steady',
  in: 'Speed up',
  out: 'Slow down',
  hold: 'Jump',
}
/** Name of the preset that has exactly these values. */
export const nameOf = <T extends object>(presets: Record<string, T>, value: T) =>
  Object.keys(presets).find((name) => JSON.stringify(presets[name]) === JSON.stringify(value))
