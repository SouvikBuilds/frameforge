import { z } from 'zod'
import { gradientPattern } from '../config/palettes'
import { soundIds, soundRate, sounds } from '../config/sounds'
import { fontIds } from '../config/fonts'

const id = z.uuid()
export const maxTime = 86_400_000_000
export const maxClips = 20_000
export const maxCanvasEdge = 3840
const time = z.int().min(0).max(maxTime)
const label = z.string().trim().min(1).max(255)
const audioInfo = z.strictObject({
  codec: label,
  channels: z.int().min(1).max(2),
  rate: z.int().positive().max(192000),
})
const fileHeader = {
  id,
  name: label,
  mime: z.string().max(128),
  size: z.int().positive(),
  modified: z.int().nonnegative(),
  duration: time.positive(),
  firstUs: z.int(),
  storageId: id,
}
const pictureInfo = {
  width: z.int().positive().max(16384),
  height: z.int().positive().max(16384),
  fps: z.number().nonnegative().max(1000),
  codec: label,
  audio: audioInfo.nullable(),
}
// Source fractions are normalized to the range that was rendered, independent of timeline speed.
export const velocitySchema = z.strictObject({
  interpolation: z.enum(['smooth', 'linear']),
  points: z
    .array(z.strictObject({ at: z.number().min(0).max(1), speed: z.number().min(0.25).max(4) }))
    .min(2)
    .max(24)
    .refine(
      (points) =>
        points[0]?.at === 0 &&
        points.at(-1)?.at === 1 &&
        points.every((p, i) => !i || p.at - points[i - 1]!.at >= 0.0099999),
      'Invalid velocity points',
    ),
})
export type Velocity = z.infer<typeof velocitySchema>
const rampSchema = z.strictObject({
  sourceId: id,
  fromUs: time,
  toUs: time,
  usedUs: time.positive(),
  curve: velocitySchema,
})
export type Ramp = z.infer<typeof rampSchema>
const videoAssetSchema = z.strictObject({
  ramp: rampSchema.optional(),
  kind: z.literal('video'),
  ...fileHeader,
  ...pictureInfo,
})
const audioAssetSchema = z.strictObject({
  kind: z.literal('audio'),
  ramp: rampSchema.optional(),
  ...fileHeader,
  audio: audioInfo,
  sfx: z.enum(soundIds).optional(),
})
// The duration of a picture is its first length on the timeline.
const imageAssetSchema = z.strictObject({
  kind: z.literal('image'),
  ...fileHeader,
  width: z.int().positive().max(16384),
  height: z.int().positive().max(16384),
})
/** A color table from a .cube file. */
const lutAssetSchema = z.strictObject({ kind: z.literal('lut'), ...fileHeader })
const assetSchema = z.discriminatedUnion('kind', [
  videoAssetSchema,
  audioAssetSchema,
  imageAssetSchema,
  lutAssetSchema,
])
// Before schema 4 every asset was a video and had no kind.
const oldAssetSchema = z.strictObject({ ...fileHeader, ...pictureInfo })
// Offsets and crops are fractions of the canvas and source, so they survive a change of resolution.
const fraction = z.number().min(0).max(1)
const visualSchema = z
  .strictObject({
    fit: z.enum(['fit', 'fill']),
    x: z.number().min(-10).max(10),
    y: z.number().min(-10).max(10),
    scale: z.number().min(0.01).max(20),
    rotation: z.number().min(-3600).max(3600),
    anchorX: fraction,
    anchorY: fraction,
    opacity: fraction,
    crop: z.strictObject({ left: fraction, top: fraction, right: fraction, bottom: fraction }),
  })
  .refine((v) => v.crop.left + v.crop.right < 1 && v.crop.top + v.crop.bottom < 1, 'Crop hides the picture')
const oldClip = {
  id,
  assetId: id,
  startUs: time,
  inUs: time,
  outUs: time,
  visual: visualSchema,
}
const amount = z.number().min(-1).max(1)
const flatLookSchema = z.strictObject({
  brightness: amount,
  contrast: amount,
  saturation: amount,
  warmth: amount,
  fade: fraction,
  vignette: fraction,
})
// Relative to the clip's own scale and position. Offsets are fractions of the canvas.
const poseSchema = z.strictObject({
  scale: z.number().min(0.05).max(20),
  x: z.number().min(-10).max(10),
  y: z.number().min(-10).max(10),
})
/** Steady movement from the start of a clip to its end. */
const steadySchema = z.strictObject({ from: poseSchema, to: poseSchema })
export const easings = ['smooth', 'linear', 'in', 'out', 'hold'] as const
const keySchema = z.strictObject({
  ...poseSchema.shape,
  // Time from the start of the clip. After a trim or split, keys outside the clip still shape the movement.
  at: z.int().min(-maxTime).max(maxTime),
  // Added to the rotation of the clip, and multiplied with its opacity.
  rotation: z.number().min(-3600).max(3600),
  opacity: fraction,
  // How the values change from this key to the next one.
  ease: z.enum(easings),
})
const keysSchema = z.strictObject({
  keys: z
    .array(keySchema)
    .min(1)
    .max(1000)
    .refine((keys) => keys.every((k, i) => !i || k.at > keys[i - 1]!.at), 'Keyframes must be in order'),
})
const motionSchema = z.union([steadySchema, keysSchema]).nullable()
const originalTransitions = ['dissolve', 'black', 'white', 'wipe', 'push', 'zoom', 'circle'] as const
export const transitions = [...originalTransitions, 'blinds', 'split', 'diagonal'] as const
export const videoEffects = ['pixelate', 'split-rgb', 'grain', 'mirror', 'soft-focus'] as const
const builtinEffectSchema = z.strictObject({ kind: z.enum(videoEffects), strength: fraction })
// Pack effects are data. A bounded 3×3 convolution and an RGB transform run in our own shader.
const coefficient = z.number().min(-16).max(16)
export const pluginSchema = z.strictObject({
  kind: z.literal('plugin'),
  name: label.max(40),
  strength: fraction,
  matrix: z.array(coefficient).length(12),
  kernel: z.array(coefficient).length(9).optional(),
})
const effectSchema = z.discriminatedUnion('kind', [builtinEffectSchema, pluginSchema])
export const blends = [
  'normal',
  'multiply',
  'screen',
  'overlay',
  'soft-light',
  'darken',
  'lighten',
  'difference',
] as const
const joinedClip = {
  ...oldClip,
  // A cross-dissolve from the clip in front. It applies only while that clip still ends at this start.
  dissolve: z.strictObject({ fromId: id, us: z.int().positive().max(20_000_000) }).nullable(),
}
export const minSpeed = 0.25
export const maxSpeed = 8
/**
 * The length on the timeline is stored, so edits at any speed stay exact to the microsecond there. The used
 * part of the source is that length times the speed, rounded.
 */
const pace = {
  durationUs: time.positive(),
  speed: z.number().min(minSpeed).max(maxSpeed),
  gain: z.number().min(0).max(2),
}
const flatClip = {
  ...oldClip,
  // A transition from the clip in front. It applies only while that clip still ends at this start.
  dissolve: z
    .strictObject({ fromId: id, us: z.int().positive().max(20_000_000), kind: z.enum(originalTransitions) })
    .nullable(),
  look: flatLookSchema,
  motion: motionSchema,
  // How the picture mixes with the layers below.
  blend: z.enum(blends),
}
const pacedClipSchema = z.strictObject({ ...flatClip, ...pace })
const animationSchema = z.strictObject({
  type: z.enum(['none', 'fade', 'slide', 'zoom', 'words']),
  us: z.int().min(0).max(10_000_000),
})
const color = z.string().regex(/^#[0-9a-f]{6}$/)
const oldTitle = {
  text: z.string().max(2000),
  font: z.enum(fontIds),
  // Font height and offsets from the centre are fractions of the canvas.
  size: z.number().min(0.01).max(1),
  color,
  align: z.enum(['left', 'center', 'right']),
  x: z.number().min(-2).max(2),
  y: z.number().min(-2).max(2),
  enter: animationSchema,
  exit: animationSchema,
}
const flatTitleSchema = z.strictObject({
  ...oldTitle,
  outlineColor: color,
  // Part of the font size.
  outline: z.number().min(0).max(0.3),
  shadow: fraction,
  boxColor: color,
  box: fraction,
})
const oldTitleClip = { id, startUs: time, durationUs: time.positive() }
const flatTitleClipSchema = z.strictObject({ ...oldTitleClip, title: flatTitleSchema, motion: motionSchema })
const trackHeader = { id, name: label, visible: z.boolean(), locked: z.boolean() }
const oldVideoTrack = {
  ...trackHeader,
  type: z.literal('video'),
  muted: z.boolean(),
  solo: z.boolean(),
  gain: z.number().min(0).max(2),
}
const pacedVideoTrackSchema = z.strictObject({ ...oldVideoTrack, clips: z.array(pacedClipSchema) })
// Before schema 5 video clips had no dissolve.
const oldVideoTrackSchema = z.strictObject({ ...oldVideoTrack, clips: z.array(z.strictObject(oldClip)) })
// Before schema 7 clips had no color adjustments or movement, and titles no outline, shadow or box.
const joinedVideoTrackSchema = z.strictObject({
  ...oldVideoTrack,
  clips: z.array(z.strictObject(joinedClip)),
})
const flatVideoTrackSchema = z.strictObject({ ...oldVideoTrack, clips: z.array(z.strictObject(flatClip)) })
// Before schema 8 movement had no keyframes, and clips had one kind of transition and no blend mode.
const steadyVideoTrackSchema = z.strictObject({
  ...oldVideoTrack,
  clips: z.array(z.strictObject({ ...joinedClip, look: flatLookSchema, motion: steadySchema.nullable() })),
})
const steadyTitleTrackSchema = z.strictObject({
  ...trackHeader,
  type: z.literal('title'),
  clips: z.array(
    z.strictObject({ ...oldTitleClip, title: flatTitleSchema, motion: steadySchema.nullable() }),
  ),
})
const oldTitleTrackSchema = z.strictObject({
  ...trackHeader,
  type: z.literal('title'),
  clips: z.array(z.strictObject({ ...oldTitleClip, title: z.strictObject(oldTitle) })),
})
const namedTitleTrackSchema = z.strictObject({
  ...trackHeader,
  type: z.literal('title'),
  clips: z.array(flatTitleClipSchema),
})
const fade = z.int().min(0).max(600_000_000)
const oldAudioClip = {
  id,
  assetId: id,
  startUs: time,
  inUs: time,
  outUs: time,
  fadeInUs: fade,
  fadeOutUs: fade,
}
const pacedAudioClipSchema = z.strictObject({ ...oldAudioClip, ...pace })
const audioTrack = {
  id,
  name: label,
  type: z.literal('audio'),
  locked: z.boolean(),
  muted: z.boolean(),
  solo: z.boolean(),
  gain: z.number().min(0).max(2),
}
const pacedAudioTrackSchema = z.strictObject({ ...audioTrack, clips: z.array(pacedAudioClipSchema) })
// Before schema 9 clips had no speed or volume.
const oldAudioTrackSchema = z.strictObject({ ...audioTrack, clips: z.array(z.strictObject(oldAudioClip)) })
/** Color tables are an imported file, by asset ID, or one that ships with the editor. */
const oldLookSchema = z.strictObject({
  ...flatLookSchema.shape,
  lut: z.union([id, z.string().regex(/^style:[a-z-]{1,40}$/)]).nullable(),
  lutAmount: fraction,
})
export const neutralGrade = { exposure: 0, shadows: 0, midtones: 0, highlights: 0, tint: 0 }
const gradeFields = {
  exposure: z.number().min(-3).max(3),
  shadows: amount,
  midtones: amount,
  highlights: amount,
  tint: amount,
}
const lookSchema = z.strictObject({
  ...flatLookSchema.shape,
  ...gradeFields,
  lut: oldLookSchema.shape.lut.or(z.string().regex(gradientPattern)),
  lutAmount: fraction,
})
export const toneKeys = lookSchema.omit({ lut: true, lutAmount: true }).keyof().options
export const maskShapes = ['rectangle', 'ellipse', 'heart', 'star', 'diamond'] as const
// The centre and size are fractions of the picture, so a mask follows its clip.
const maskSchema = z.strictObject({
  shape: z.enum(maskShapes),
  x: z.number().min(-1).max(2),
  y: z.number().min(-1).max(2),
  width: z.number().min(0.01).max(3),
  height: z.number().min(0.01).max(3),
  feather: fraction,
  invert: z.boolean(),
})
export const graphicShapes = [...maskShapes, 'triangle', 'line', 'arrow'] as const
/** A shape or picture in place of the text. Both sizes are fractions of the canvas height. */
const graphicSchema = z.strictObject({
  kind: z.enum([...graphicShapes, 'image']),
  width: z.number().min(0.005).max(10),
  height: z.number().min(0.005).max(10),
  assetId: id.nullable(),
})
const titleSchema = z.strictObject({ ...flatTitleSchema.shape, graphic: graphicSchema.nullable() })
/** Volume at times from the start of the clip. It changes evenly between them. */
const levelsSchema = z
  .array(z.strictObject({ at: z.int().min(-maxTime).max(maxTime), gain: z.number().min(0).max(2) }))
  .max(5000)
  .refine((list) => list.every((p, i) => !i || p.at > list[i - 1]!.at), 'Volume points must be in order')
const soundFields = {
  levels: levelsSchema,
  // Filters that make a voice easier to understand.
  clear: z.boolean(),
}
const maskedClipSchema = z.strictObject({
  ...pacedClipSchema.shape,
  ...soundFields,
  look: oldLookSchema,
  mask: maskSchema.nullable(),
})
/** Colors at times from the start of the clip. They change evenly between them and replace those of the look. */
const colorTime = z.int().min(-maxTime).max(maxTime)
const colorsSchema = z
  .array(z.strictObject({ ...flatLookSchema.shape, ...gradeFields, at: colorTime }))
  .max(1000)
  .refine((list) => list.every((p, i) => !i || p.at > list[i - 1]!.at), 'Color points must be in order')
const colorClipSchema = z.strictObject({
  ...maskedClipSchema.shape,
  colors: z.array(z.strictObject({ ...flatLookSchema.shape, at: colorTime })).max(1000),
})
const oldEffectClipSchema = z.strictObject({
  ...colorClipSchema.shape,
  dissolve: z
    .strictObject({ fromId: id, us: z.int().positive().max(20_000_000), kind: z.enum(transitions) })
    .nullable(),
  effect: builtinEffectSchema.nullable(),
})
const clipSchema = z.strictObject({
  ...oldEffectClipSchema.shape,
  look: lookSchema,
  colors: colorsSchema,
  effect: effectSchema.nullable(),
})
const audioClipSchema = z.strictObject({ ...pacedAudioClipSchema.shape, ...soundFields })
const titleClipSchema = z.strictObject({ ...oldTitleClip, title: titleSchema, motion: motionSchema })
const videoTrackSchema = z.strictObject({ ...oldVideoTrack, clips: z.array(clipSchema) })
const audioTrackSchema = z.strictObject({ ...audioTrack, clips: z.array(audioClipSchema) })
// Before schema 11 colors could not change inside a clip.
const maskedVideoTrackSchema = z.strictObject({ ...oldVideoTrack, clips: z.array(maskedClipSchema) })
const titleTrackSchema = z.strictObject({
  ...trackHeader,
  type: z.literal('title'),
  clips: z.array(titleClipSchema),
})
const trackSchema = z.discriminatedUnion('type', [videoTrackSchema, titleTrackSchema, audioTrackSchema])
/** Limit for each track type. */
export const maxTracks = 8
const header = {
  id,
  name: label,
  created: z.int().nonnegative(),
  modified: z.int().nonnegative(),
  canvas: z.strictObject({
    width: z.int().min(2).max(maxCanvasEdge).multipleOf(2),
    height: z.int().min(2).max(maxCanvasEdge).multipleOf(2),
    fps: z.int().min(1).max(60),
    background: z.literal('#000000'),
  }),
}
const oldAssets = z.array(oldAssetSchema).max(2000)
const schema = z
  .strictObject({
    schemaVersion: z.literal(13),
    palettes: z
      .array(z.strictObject({ name: label.max(24), stops: z.array(color).length(5) }))
      .max(64)
      .optional(),
    ...header,
    assets: z.array(assetSchema).max(2000),
    sequence: z.strictObject({
      id,
      name: label,
      // Audio tracks first, then picture layers from bottom to top.
      tracks: z
        .array(trackSchema)
        .min(1)
        .max(3 * maxTracks),
    }),
  })
  .superRefine((p, ctx) => {
    const fail = (message: string) => ctx.addIssue({ code: 'custom', message })
    const assets = new Map(p.assets.map((a) => [a.id, a]))
    for (const asset of p.assets) {
      if ('ramp' in asset && asset.ramp) {
        const { sourceId, fromUs, toUs, usedUs } = asset.ramp
        const source = assets.get(sourceId)
        if (
          sourceId === asset.id ||
          source?.kind !== asset.kind ||
          fromUs >= toUs ||
          toUs > source.duration ||
          usedUs > asset.duration
        )
          fail('Invalid velocity source')
      }
      if (asset.kind !== 'audio' || !asset.sfx) continue
      const { seconds } = sounds[asset.sfx]
      if (
        asset.duration !== Math.round(seconds * 1_000_000) ||
        asset.size !== 44 + 2 * Math.round(seconds * soundRate) ||
        asset.audio.rate !== soundRate ||
        asset.audio.channels !== 1 ||
        asset.firstUs !== 0
      )
        fail('Invalid built-in sound')
    }
    const { tracks } = p.sequence
    const clips = tracks.flatMap((t): { id: string }[] => t.clips)
    if (
      assets.size !== p.assets.length ||
      new Set(clips.map((c) => c.id)).size !== clips.length ||
      new Set(tracks.map((t) => t.id)).size !== tracks.length
    )
      fail('Duplicate asset, track or clip ID')
    if (clips.length > maxClips) fail('Too many clips')
    for (const type of ['video', 'title', 'audio'])
      if (tracks.filter((t) => t.type === type).length > maxTracks) fail('Too many tracks')
    if (!tracks.some((t) => t.type === 'video')) fail('A sequence needs a video track')
    for (const track of tracks) {
      let end = 0
      for (const c of track.clips) {
        if ('assetId' in c) {
          const asset = assets.get(c.assetId)
          if (!asset || c.inUs >= c.outUs || c.outUs > asset.duration || asset.kind !== track.type)
            fail('Invalid clip source range')
          // Each edit rounds the source to whole microseconds.
          if (Math.abs(c.outUs - c.inUs - c.durationUs * c.speed) > (c.speed === 1 ? 0 : 5000))
            fail('Clip length does not match its speed')
        }
        if (c.startUs < end) fail('Clips on one track must be ordered and cannot overlap')
        if (
          'look' in c &&
          c.look.lut &&
          !c.look.lut.startsWith('style:') &&
          !gradientPattern.test(c.look.lut) &&
          assets.get(c.look.lut)?.kind !== 'lut'
        )
          fail('Missing color table')
        if ('title' in c && c.title.graphic) {
          const { kind, assetId } = c.title.graphic
          if ((kind === 'image') !== !!assetId || (assetId && assets.get(assetId)?.kind !== 'image'))
            fail('Missing picture')
        }
        end = c.startUs + c.durationUs
      }
      if (end > maxTime) fail('Maximum sequence length is 24 hours')
    }
  })
export type Project = z.infer<typeof schema>
export type Clip = z.infer<typeof clipSchema>
export type TitleClip = z.infer<typeof titleClipSchema>
export type Title = z.infer<typeof titleSchema>
export type VideoTrack = z.infer<typeof videoTrackSchema>
export type TitleTrack = z.infer<typeof titleTrackSchema>
export type AudioTrack = z.infer<typeof audioTrackSchema>
export type AudioClip = z.infer<typeof audioClipSchema>
export type Track = VideoTrack | TitleTrack | AudioTrack
export type Visual = z.infer<typeof visualSchema>
export type Look = z.infer<typeof lookSchema>
export type Pose = z.infer<typeof poseSchema>
export type Key = z.infer<typeof keySchema>
export type VideoEffect = z.infer<typeof effectSchema>
export type Transition = (typeof transitions)[number]
export type BlendMode = (typeof blends)[number]
export type SteadyMotion = z.infer<typeof steadySchema>
export type Motion = z.infer<typeof motionSchema>
export type Asset = z.infer<typeof assetSchema>
export type VideoAsset = z.infer<typeof videoAssetSchema>
export type AudioAsset = z.infer<typeof audioAssetSchema>
export type ImageAsset = z.infer<typeof imageAssetSchema>
export type Mask = z.infer<typeof maskSchema>
export type Graphic = z.infer<typeof graphicSchema>
export type GraphicShape = (typeof graphicShapes)[number]
export type ColorPoint = z.infer<typeof colorsSchema>[number]
export type Level = z.infer<typeof levelsSchema>[number]

export const newVisual = (): Visual => ({
  fit: 'fit',
  x: 0,
  y: 0,
  scale: 1,
  rotation: 0,
  anchorX: 0.5,
  anchorY: 0.5,
  opacity: 1,
  crop: { left: 0, top: 0, right: 0, bottom: 0 },
})
const plainText = { outlineColor: '#000000', outline: 0, shadow: 0, boxColor: '#000000', box: 0 }
export const newTitle = (): Title => ({
  text: 'Your title here',
  font: 'sans',
  size: 0.1,
  color: '#ffffff',
  align: 'center',
  x: 0,
  y: 0,
  enter: { type: 'fade', us: 500_000 },
  exit: { type: 'fade', us: 500_000 },
  ...plainText,
  graphic: null,
})
export const newTitleTrack = (name: string): TitleTrack => ({
  id: uid(),
  type: 'title',
  name,
  visible: true,
  locked: false,
  clips: [],
})
export const newAudioTrack = (name: string): AudioTrack => ({
  id: uid(),
  type: 'audio',
  name,
  locked: false,
  muted: false,
  solo: false,
  gain: 1,
  clips: [],
})
export const newTrack = (name: string): VideoTrack => ({
  id: uid(),
  type: 'video',
  name,
  visible: true,
  locked: false,
  muted: false,
  solo: false,
  gain: 1,
  clips: [],
})

// Schema 1 had one gapless track. Clip positions were the sum of preceding durations.
const schema1 = z.strictObject({
  schemaVersion: z.literal(1),
  ...header,
  assets: oldAssets,
  sequence: z.strictObject({
    id,
    name: label,
    track: z.strictObject({
      id,
      type: z.literal('video'),
      name: label,
      muted: z.boolean(),
      clips: z.array(z.strictObject({ id, assetId: id, inUs: time, outUs: time })).max(20000),
    }),
  }),
})
function upgrade1(value: unknown) {
  const old = schema1.parse(value)
  const { track, ...sequence } = old.sequence
  let startUs = 0
  const clips = track.clips.map((c) => {
    const clip = { ...c, startUs, visual: newVisual() }
    startUs += c.outUs - c.inUs
    return clip
  })
  return {
    ...old,
    schemaVersion: 2,
    sequence: { ...sequence, tracks: [{ ...newTrack(track.name), id: track.id, muted: track.muted, clips }] },
  }
}
// Schema 0 was the pre-release format without a track mute flag.
function upgrade0(value: unknown) {
  const old = z
    .object({ sequence: z.object({ track: z.looseObject({}) }).loose() })
    .loose()
    .parse(value)
  return {
    ...old,
    schemaVersion: 1,
    sequence: {
      ...old.sequence,
      track: { ...old.sequence.track, muted: old.sequence.track.muted ?? false },
    },
  }
}
// Schema 2 had video tracks only. They are unchanged in schema 3.
function upgrade2(value: unknown) {
  const old = z
    .object({ sequence: z.object({ tracks: z.array(oldVideoTrackSchema) }).loose() })
    .loose()
    .parse(value)
  return { ...old, schemaVersion: 3 }
}
// Schema 4 added audio files and audio tracks.
function upgrade3(value: unknown) {
  const old = z
    .object({
      assets: oldAssets,
      sequence: z
        .object({ tracks: z.array(z.discriminatedUnion('type', [oldVideoTrackSchema, oldTitleTrackSchema])) })
        .loose(),
    })
    .loose()
    .parse(value)
  return { ...old, schemaVersion: 4, assets: old.assets.map((a) => ({ kind: 'video', ...a })) }
}
// Schema 5 added cross-dissolves.
function upgrade4(value: unknown) {
  const track = z.discriminatedUnion('type', [oldVideoTrackSchema, oldTitleTrackSchema, oldAudioTrackSchema])
  const old = z
    .object({ sequence: z.object({ tracks: z.array(track) }).loose() })
    .loose()
    .parse(value)
  const tracks = old.sequence.tracks.map((t) =>
    t.type === 'video' ? { ...t, clips: t.clips.map((c) => ({ ...c, dissolve: null })) } : t,
  )
  return { ...old, schemaVersion: 5, sequence: { ...old.sequence, tracks } }
}
// Schema 6 added the bundled title fonts. Older versions cannot read a title that uses one.
const upgrade5 = (value: unknown) => ({ ...z.looseObject({}).parse(value), schemaVersion: 6 })
const flatLook = () => ({ brightness: 0, contrast: 0, saturation: 0, warmth: 0, fade: 0, vignette: 0 })
// Schema 7 added color, movement and title styles.
function upgrade6(value: unknown) {
  const track = z.discriminatedUnion('type', [
    joinedVideoTrackSchema,
    oldTitleTrackSchema,
    oldAudioTrackSchema,
  ])
  const old = z
    .object({ sequence: z.object({ tracks: z.array(track) }).loose() })
    .loose()
    .parse(value)
  const tracks = old.sequence.tracks.map((t) => {
    if (t.type === 'video')
      return { ...t, clips: t.clips.map((c) => ({ ...c, look: flatLook(), motion: null })) }
    if (t.type === 'title')
      return {
        ...t,
        clips: t.clips.map((c) => ({ ...c, title: { ...c.title, ...plainText }, motion: null })),
      }
    return t
  })
  return { ...old, schemaVersion: 7, sequence: { ...old.sequence, tracks } }
}
// Schema 8 added keyframes, more transitions and blend modes.
function upgrade7(value: unknown) {
  const track = z.discriminatedUnion('type', [
    steadyVideoTrackSchema,
    steadyTitleTrackSchema,
    oldAudioTrackSchema,
  ])
  const old = z
    .object({ sequence: z.object({ tracks: z.array(track) }).loose() })
    .loose()
    .parse(value)
  const tracks = old.sequence.tracks.map((t) =>
    t.type === 'video'
      ? {
          ...t,
          clips: t.clips.map((c) => ({
            ...c,
            dissolve: c.dissolve && { ...c.dissolve, kind: 'dissolve' },
            blend: 'normal',
          })),
        }
      : t,
  )
  return { ...old, schemaVersion: 8, sequence: { ...old.sequence, tracks } }
}
// Schema 9 added speed and volume to clips with a media file.
function upgrade8(value: unknown) {
  const track = z.discriminatedUnion('type', [
    flatVideoTrackSchema,
    namedTitleTrackSchema,
    oldAudioTrackSchema,
  ])
  const old = z
    .object({ sequence: z.object({ tracks: z.array(track) }).loose() })
    .loose()
    .parse(value)
  const paced = <C extends { inUs: number; outUs: number }>(c: C) => ({
    ...c,
    durationUs: c.outUs - c.inUs,
    speed: 1,
    gain: 1,
  })
  const tracks = old.sequence.tracks.map((t) => {
    if (t.type === 'video') return { ...t, clips: t.clips.map(paced) }
    return t.type === 'audio' ? { ...t, clips: t.clips.map(paced) } : t
  })
  return { ...old, schemaVersion: 9, sequence: { ...old.sequence, tracks } }
}
// Schema 10 added graphics, masks, color tables and volume points.
function upgrade9(value: unknown) {
  const track = z.discriminatedUnion('type', [
    pacedVideoTrackSchema,
    namedTitleTrackSchema,
    pacedAudioTrackSchema,
  ])
  const old = z
    .object({ sequence: z.object({ tracks: z.array(track) }).loose() })
    .loose()
    .parse(value)
  const sound = { levels: [], clear: false }
  const tracks = old.sequence.tracks.map((t) => {
    if (t.type === 'title')
      return { ...t, clips: t.clips.map((c) => ({ ...c, title: { ...c.title, graphic: null } })) }
    if (t.type === 'audio') return { ...t, clips: t.clips.map((c) => ({ ...c, ...sound })) }
    const clips = t.clips.map((c) => ({
      ...c,
      ...sound,
      look: { ...c.look, lut: null, lutAmount: 1 },
      mask: null,
    }))
    return { ...t, clips }
  })
  return { ...old, schemaVersion: 10, sequence: { ...old.sequence, tracks } }
}
// Schema 11 added color points.
function upgrade10(value: unknown) {
  const track = z.discriminatedUnion('type', [maskedVideoTrackSchema, titleTrackSchema, audioTrackSchema])
  const old = z
    .object({ sequence: z.object({ tracks: z.array(track) }).loose() })
    .loose()
    .parse(value)
  const tracks = old.sequence.tracks.map((t) =>
    t.type === 'video' ? { ...t, clips: t.clips.map((c) => ({ ...c, colors: [] })) } : t,
  )
  return { ...old, schemaVersion: 11, sequence: { ...old.sequence, tracks } }
}
// Schema 12 adds an optional video effect and expands the transition choices.
function upgrade11(value: unknown) {
  const colorTrack = z.strictObject({ ...oldVideoTrack, clips: z.array(colorClipSchema) })
  const track = z.discriminatedUnion('type', [colorTrack, titleTrackSchema, audioTrackSchema])
  const old = z
    .object({ sequence: z.object({ tracks: z.array(track) }).loose() })
    .loose()
    .parse(value)
  const tracks = old.sequence.tracks.map((t) =>
    t.type === 'video' ? { ...t, clips: t.clips.map((c) => ({ ...c, effect: null })) } : t,
  )
  return { ...old, schemaVersion: 12, sequence: { ...old.sequence, tracks } }
}
// Schema 13 adds tonal ranges, tint, linear exposure and embedded effect plugins.
function upgrade12(value: unknown) {
  const video = z.strictObject({ ...oldVideoTrack, clips: z.array(oldEffectClipSchema) })
  const track = z.discriminatedUnion('type', [video, titleTrackSchema, audioTrackSchema])
  const old = z
    .object({ sequence: z.object({ tracks: z.array(track) }).loose() })
    .loose()
    .parse(value)
  const tracks = old.sequence.tracks.map((t) => {
    if (t.type !== 'video') return t
    const clips = t.clips.map((c) => ({
      ...c,
      look: { ...c.look, ...neutralGrade },
      colors: c.colors.map((point) => ({ ...point, ...neutralGrade })),
    }))
    return { ...t, clips }
  })
  return { ...old, schemaVersion: 13, sequence: { ...old.sequence, tracks } }
}
export const schemaVersion = 13
export const versionOf = (value: unknown) => z.object({ schemaVersion: z.int() }).parse(value).schemaVersion
export function readProject(value: unknown): Project {
  const version = versionOf(value)
  if (version < 0 || version > schemaVersion) throw Error('This project requires a different editor version.')
  let current = value
  if (version < 1) current = upgrade0(current)
  if (version < 2) current = upgrade1(current)
  if (version < 3) current = upgrade2(current)
  if (version < 4) current = upgrade3(current)
  if (version < 5) current = upgrade4(current)
  if (version < 6) current = upgrade5(current)
  if (version < 7) current = upgrade6(current)
  if (version < 8) current = upgrade7(current)
  if (version < 9) current = upgrade8(current)
  if (version < 10) current = upgrade9(current)
  if (version < 11) current = upgrade10(current)
  if (version < 12) current = upgrade11(current)
  if (version < 13) current = upgrade12(current)
  return schema.parse(current)
}
export const uid = () => crypto.randomUUID()
export function newProject(name = 'Untitled project'): Project {
  const now = Date.now()
  return {
    id: uid(),
    schemaVersion,
    name,
    created: now,
    modified: now,
    canvas: { width: 1920, height: 1080, background: '#000000', fps: 30 },
    assets: [],
    sequence: {
      id: uid(),
      name: 'Sequence 01',
      tracks: [newTrack('Video 1')],
    },
  }
}
