import { Input, BlobSource, MP4, QTFF, WEBM, MATROSKA } from 'mediabunny'
export const openInput = (file: Blob) =>
  new Input({ source: new BlobSource(file), formats: [MP4, QTFF, WEBM, MATROSKA] })
export { CanvasSink, canEncodeAudio, canEncodeVideo, Quality } from 'mediabunny'
