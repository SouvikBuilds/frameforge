import {
  neutralGrade,
  type BlendMode,
  type Key,
  type Look,
  type SteadyMotion,
  type Transition,
  type videoEffects,
} from '../types/project'

const plain: Look = {
  brightness: 0,
  contrast: 0,
  saturation: 0,
  warmth: 0,
  fade: 0,
  vignette: 0,
  ...neutralGrade,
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
  'Window light': { ...plain, exposure: 0.35, shadows: 0.28, highlights: -0.4, warmth: 0.08 },
  'Clean portrait': {
    ...plain,
    shadows: 0.17,
    midtones: 0.16,
    highlights: -0.2,
    tint: 0.09,
    saturation: -0.05,
  },
  'Dusk rose': { ...plain, exposure: -0.2, tint: 0.48, warmth: 0.22, fade: 0.21, highlights: -0.26 },
  'City lights': {
    ...plain,
    contrast: 0.23,
    shadows: 0.06,
    highlights: -0.35,
    saturation: 0.48,
    tint: 0.14,
    warmth: -0.25,
  },
  'Pine trail': { ...plain, warmth: -0.15, tint: -0.44, shadows: -0.23, midtones: 0.12, fade: 0.19 },
  'Copper print': { ...plain, warmth: 0.74, contrast: 0.26, shadows: -0.14, saturation: -0.64, fade: 0.25 },
  'Pearl mono': { ...plain, saturation: -1, exposure: 0.3, shadows: 0.28, highlights: -0.38, fade: 0.16 },
  'Deep sea': {
    ...plain,
    exposure: -0.4,
    shadows: -0.36,
    warmth: -0.72,
    tint: -0.27,
    saturation: 0.21,
    vignette: 0.33,
  },
  'Instant film': {
    ...plain,
    exposure: 0.15,
    shadows: 0.3,
    contrast: 0.17,
    fade: 0.5,
    warmth: 0.21,
    tint: 0.13,
  },
  'Red velvet': { ...plain, contrast: 0.12, midtones: -0.3, warmth: 0.56, tint: 0.38, vignette: 0.48 },
  'High noon': { ...plain, shadows: 0.52, highlights: -0.62, saturation: 0.16, contrast: 0.09 },
  Moonstone: { ...plain, saturation: -0.76, warmth: -0.34, tint: 0.13, midtones: -0.27, highlights: 0.23 },
}
export function tonesOf(look: Look) {
  const { lut: _, lutAmount: __, ...tones } = look
  return tones
}
export const filterTones = (name: string) => tonesOf(looks[name]!)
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
export const effectNames: Record<(typeof videoEffects)[number], string> = {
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
