import { Input, BlobSource, ADTS, FLAC, MATROSKA, MP3, MP4, OGG, QTFF, WAVE, WEBM } from 'mediabunny'
export const openInput = (file: Blob) =>
  new Input({
    source: new BlobSource(file),
    formats: [MP4, QTFF, WEBM, MATROSKA, MP3, WAVE, OGG, FLAC, ADTS],
  })
export { AudioSampleSink, CanvasSink, canEncodeAudio, canEncodeVideo, Quality } from 'mediabunny'
