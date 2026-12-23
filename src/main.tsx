import '@fontsource-variable/sofia-sans-extra-condensed/wght.css'
import '@fontsource-variable/sofia-sans/wght.css'
import '@fontsource-variable/spline-sans-mono/wght.css'
import './theme.css'
import './app.css'
import { createRoot } from 'react-dom/client'
import { App } from './ui/App'
import { start } from './state'
createRoot(document.getElementById('root')!).render(<App />)
start()
