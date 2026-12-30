export const soundIds = ['whoosh', 'sweep', 'impact', 'pop', 'click', 'shutter', 'tape', 'glitch'] as const
export type SoundId = (typeof soundIds)[number]
export const sounds: Record<SoundId, { name: string; seconds: number }> = {
  whoosh: { name: 'Air whoosh', seconds: 0.8 },
  sweep: { name: 'Rising sweep', seconds: 1.2 },
  impact: { name: 'Low impact', seconds: 0.9 },
  pop: { name: 'Bubble pop', seconds: 0.22 },
  click: { name: 'Switch click', seconds: 0.14 },
  shutter: { name: 'Camera shutter', seconds: 0.36 },
  tape: { name: 'Tape stop', seconds: 0.64 },
  glitch: { name: 'Digital glitch', seconds: 0.48 },
}
export const soundRate = 48000
