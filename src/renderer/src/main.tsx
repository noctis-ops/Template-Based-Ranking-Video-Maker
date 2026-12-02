import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { installFonts } from './lib/fonts'
import './styles/global.css'

installFonts()

const container = document.getElementById('root')
if (!container) throw new Error('root container missing')

createRoot(container).render(
  <StrictMode>
    <App />
  </StrictMode>
)
