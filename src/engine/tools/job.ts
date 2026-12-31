import type { Project } from '../../types/project'
import type { LanguageId } from '../speech/models'
import type { Word } from '../speech/pieces'
import type { Range } from '../timeline'
import type { RampCurve } from './retime'

export type CopyKind = 'background' | 'steady' | 'light' | 'reverse' | 'freeze' | 'ramp' | 'denoise'
export type Task =
  | { task: 'words'; project: Project; language: LanguageId }
  | { task: 'sound'; project: Project; pause: number }
  /** Follows the picture at a point, given in fractions of the canvas, between two timeline times. */
  | { task: 'follow'; project: Project; from: number; to: number; x: number; y: number }
  /** Makes a changed copy of one video between two source times. */
  | {
      task: 'copy'
      assetId: string
      from: number
      to: number
      how: CopyKind
      curve?: RampCurve
      temp: string
    }
export type ToolJob = Task & { files: Record<string, File>; reader: MessagePort }
/** Where somebody speaks, and the loudness of every 20 ms. */
export type Sound = { speech: Range[]; loudness: Float32Array }
export type PathPoint = { t: number; x: number; y: number }
export type Stage = 'sound' | 'download' | 'listen' | 'look' | 'draw'
export type ToolResult =
  | { stage: Stage; fraction: number }
  | { words: Word[] }
  | { sound: Sound }
  | { path: PathPoint[]; lost: boolean }
  | { copy: Blob | ArrayBuffer; extension: 'webm' | 'mp4' | 'wav' }
  | { error: string }
export type Report = (stage: Stage, fraction: number) => void
export const stages: Record<Stage, string> = {
  sound: 'Reading the sound',
  download: 'Preparing the model',
  listen: 'Listening',
  look: 'Looking at the video',
  draw: 'Making the new clip',
}
