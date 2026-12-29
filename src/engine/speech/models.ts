/** Speech models at fixed revisions. They are downloaded only when the user starts subtitles. */
export const languages = {
  en: {
    name: 'English',
    language: 'english',
    model: 'onnx-community/whisper-base_timestamped',
    revision: '608c49e61301901684bc36cac8f74b95ff6b5a8e',
    megabytes: 110,
    dtype: 'q8',
    device: 'wasm',
    /** The model reports when each word is spoken. */
    timed: true,
    note: 'Usually accurate. In our test about one word in ten needed a correction, mostly names and numbers.',
  },
  bn: {
    name: 'বাংলা (Bengali)',
    language: 'bengali',
    model: 'subtitleking/omikhan-bangla-whisper-medium-onnx',
    revision: 'b831435dc35a0ababbaf2e4358a5c4e8caf4b7a3',
    megabytes: 1115,
    // The files that exist for this model. They need a graphics processor to be fast enough.
    dtype: { encoder_model: 'fp16', decoder_model_merged: 'q4' },
    device: 'webgpu',
    timed: false,
    note: 'Usually accurate. In our test about one word in six needed a correction.',
  },
} as const
/** Whether this browser can run the model. */
export const runs = (id: LanguageId) => languages[id].device === 'wasm' || 'gpu' in navigator
export type LanguageId = keyof typeof languages
export const languageIds = Object.keys(languages) as LanguageId[]
/** The program that runs the models. Its bytes are checked before use. */
export const runtime = {
  url: 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/ort-wasm-simd-threaded.asyncify.wasm',
  sha256: 'ca319e9539cd0f1e291cf56074760121eaf39650f5dbf84b6e52c07f4b2944ec',
}
