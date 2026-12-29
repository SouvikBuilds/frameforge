import {
  Input,
  BlobSource,
  BufferSource,
  CustomSource,
  ADTS,
  FLAC,
  MATROSKA,
  MP3,
  MP4,
  OGG,
  QTFF,
  WAVE,
  WEBM,
} from 'mediabunny'
/** Reads bytes of a file by another route than the file itself. */
export type ReadBytes = (start: number, end: number) => Promise<Uint8Array>
export const openInput = (file: Blob | ArrayBuffer, read?: ReadBytes) =>
  new Input({
    source:
      file instanceof ArrayBuffer
        ? new BufferSource(file)
        : read
          ? new CustomSource({ getSize: () => file.size, read, prefetchProfile: 'fileSystem' })
          : new BlobSource(file),
    formats: [MP4, QTFF, WEBM, MATROSKA, MP3, WAVE, OGG, FLAC, ADTS],
  })
export { AudioSampleSink, CanvasSink, canEncodeAudio, canEncodeVideo, Quality } from 'mediabunny'
