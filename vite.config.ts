import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig(({ mode }) => {
  const standalone = mode === 'standalone'
  return {
    base: './',
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: standalone
        ? [{ find: /export\.worker\.ts\?worker$/, replacement: 'export.worker.ts?worker&inline' }]
        : [],
    },
    build: {
      target: 'es2022',
      cssCodeSplit: false,
      // The single file carries its fonts.
      assetsInlineLimit: standalone ? 1_000_000 : undefined,
      outDir: standalone ? '.standalone' : 'dist',
      rolldownOptions: { output: { codeSplitting: !standalone } },
    },
    server: { host: '127.0.0.1' },
    preview: { host: '127.0.0.1' },
  }
})
