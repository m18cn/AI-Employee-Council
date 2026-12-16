import '@fontsource-variable/inter'
import '@fontsource-variable/jetbrains-mono'
import './index.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.jsx'
import { AppProvider } from './state/AppContext.jsx'

const embedded = new URLSearchParams(window.location.search).has('embedded')

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <AppProvider embedded={embedded}>
      <App />
    </AppProvider>
  </StrictMode>,
)
