import { z } from 'zod'
import { pluginSchema } from '../../types/project'
import starter from '../../../docs/FrameForge-Starter.ffpack.json'

const packSchema = z
  .strictObject({
    format: z.literal('frameforge-effects-v1'),
    name: z.string().trim().min(1).max(48),
    effects: z.array(pluginSchema).min(1).max(24),
  })
  .refine(({ effects }) => new Set(effects.map((f) => f.name)).size === effects.length)
export type EffectPack = z.infer<typeof packSchema>
export const starterPack = packSchema.parse(starter)
export const installedPacks = z.array(packSchema).max(32)
export async function readPack(file: Blob): Promise<EffectPack> {
  if (file.size > 128 * 1024) throw Error('Choose a FrameForge pack under 128 KB.')
  const text = await file.text()
  try {
    return packSchema.parse(JSON.parse(text))
  } catch {
    throw Error('Invalid effect pack. Choose a FrameForge .ffpack.json file.')
  }
}
export function installPack(packs: EffectPack[], pack: EffectPack) {
  if (packs.some((p) => p.name === pack.name))
    throw Error('A pack with this name is already installed. Remove it first to replace it.')
  if (packs.length >= 32) throw Error('Remove a pack before adding another.')
  return [pack, ...packs]
}
export function downloadPack(pack: EffectPack) {
  const file = new Blob([JSON.stringify(pack, null, 2)], { type: 'application/json' })
  const link = document.createElement('a')
  link.href = URL.createObjectURL(file)
  link.download = pack.name.replace(/[^a-zA-Z0-9_-]+/g, '-') + '.ffpack.json'
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 30000)
}
