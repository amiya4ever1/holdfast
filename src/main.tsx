import '@fontsource-variable/archivo/wdth.css'
import '@fontsource-variable/martian-mono/wght.css'
import './theme.css'
import './app.css'
import { createRoot } from 'react-dom/client'
import { App } from './ui/App'
import { start } from './state'
createRoot(document.getElementById('root')!).render(<App />)
start()
