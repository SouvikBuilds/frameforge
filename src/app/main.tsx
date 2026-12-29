import { createRoot } from 'react-dom/client'
import { App } from './App'
import { brand } from '../config/brand'
import './style.css'
document.title = brand
createRoot(document.getElementById('root')!).render(<App />)
// Installing and working offline need a website. The single file already works offline.
if (import.meta.env.PROD && import.meta.env.MODE !== 'standalone' && 'serviceWorker' in navigator) {
  const link = Object.assign(document.createElement('link'), {
    rel: 'manifest',
    href: './manifest.webmanifest',
  })
  document.head.append(link)
  void navigator.serviceWorker.register('./sw.js').catch(() => undefined)
}
