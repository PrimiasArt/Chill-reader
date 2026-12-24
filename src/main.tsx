import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import './xianxia.css'
import App from './App.tsx'
import { applyUiTheme, getUiTheme } from './services/uiTheme'

applyUiTheme(getUiTheme())

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
