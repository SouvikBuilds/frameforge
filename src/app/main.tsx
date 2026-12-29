import { createRoot } from 'react-dom/client'
import { App } from './App'
import { brand } from '../config/brand'
import './style.css'
document.title = brand
createRoot(document.getElementById('root')!).render(<App />)
