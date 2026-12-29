export function detectCapabilities() {
  const canvas = document.createElement('canvas')
  const gl = canvas.getContext('webgl2')
  gl?.getExtension('WEBGL_lose_context')?.loseContext()
  return {
    'Secure context': window.isSecureContext,
    VideoDecoder: 'VideoDecoder' in window,
    VideoEncoder: 'VideoEncoder' in window,
    AudioDecoder: 'AudioDecoder' in window,
    AudioEncoder: 'AudioEncoder' in window,
    WebGPU: 'gpu' in navigator,
    WebGL2: !!gl,
    OffscreenCanvas: 'OffscreenCanvas' in window,
    OPFS: !!navigator.storage?.getDirectory,
    'File System Access': 'showSaveFilePicker' in window,
    SharedArrayBuffer: crossOriginIsolated && 'SharedArrayBuffer' in window,
    AudioWorklet: 'AudioWorkletNode' in window,
  }
}
