import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

/**
 * The speech program is downloaded and checked at run time, so its file stays out of the build. The original
 * expression also fails in a worker that has no web address, as in the single file version.
 */
const externalSpeechProgram = {
  name: 'external-speech-program',
  transform(code: string, id: string) {
    if (!id.includes('ort.webgpu.bundle.min')) return
    const path = 'new URL("ort-wasm-simd-threaded.asyncify.wasm",import.meta.url).href'
    if (!code.includes(path)) throw Error('The speech runtime has changed. Review this step.')
    return { code: code.replaceAll(path, '"ort-wasm-simd-threaded.asyncify.wasm"'), map: null }
  },
}
export default defineConfig(({ mode }) => {
  const standalone = mode === 'standalone'
  return {
    base: './',
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: standalone
        ? [{ find: /(export|media)\.worker\.ts\?worker$/, replacement: '$1.worker.ts?worker&inline' }]
        : [],
    },
    worker: { plugins: () => [externalSpeechProgram] },
    build: {
      target: 'es2022',
      cssCodeSplit: false,
      // The single file carries its fonts.
      assetsInlineLimit: standalone ? 1_000_000 : undefined,
      outDir: standalone ? '.standalone' : 'dist',
      rolldownOptions: {
        output: {
          // Preload the importer with the page and cache it separately from editor updates.
          codeSplitting: standalone ? false : { groups: [{ name: 'input', test: /\/decoder\/input\.ts$/ }] },
        },
      },
    },
    server: { host: '127.0.0.1' },
    preview: { host: '127.0.0.1' },
  }
})
