import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource/instrument-sans/400.css'
import '@fontsource/instrument-sans/500.css'
import '@fontsource/instrument-sans/600.css'
import '@fontsource/ibm-plex-mono/400.css'
import '@fontsource/ibm-plex-mono/500.css'
// Geist is one of the resume fonts (Design tab); bundled like the others.
import '@fontsource/geist/400.css'
import '@fontsource/geist/600.css'
import '@fontsource/geist/700.css'
import './styles/fonts.css'
import './styles/base.css'
import App from './App.tsx'
import OwnKeyBox from './components/workspace/OwnKeyBox.tsx'
import { installOwnKeyFetch } from './api/ownKey.ts'
import { applySavedTheme } from './editor/useTheme.ts'

applySavedTheme()

installOwnKeyFetch()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
    <OwnKeyBox />
  </StrictMode>,
)
