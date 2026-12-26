import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { Landing } from './Landing'
import { hasLab } from './labClient'
import { App } from './App'
import './styles.css'
import './check.css'
import './lab.css'
import './playground.css'
import './onboarding.css'
import './home.css'
import './studio.css'

// Shared links from the original playground, the offline kit and the local
// SDK lab all go straight to the workspace.
const home =
  !hasLab &&
  location.protocol !== 'file:' &&
  !location.pathname.endsWith('/200ish.html') &&
  !location.pathname.startsWith('/playground') &&
  !location.hash.startsWith('#v=')
if (!home) document.title = '200ish · Account export playground'

createRoot(document.getElementById('root')!).render(
  <StrictMode>{home ? <Landing /> : <App />}</StrictMode>,
)
