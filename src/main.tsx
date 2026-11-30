import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { enableTouchDrag } from './touch'
import { installImeGuard } from './ime'
import { installDragAutoScroll } from './dnd'
import { AuthGate } from './components/AuthGate'
import { nameIconButtons } from './a11y'
import { capturePendingJoin } from './projects'

enableTouchDrag()
installImeGuard()
installDragAutoScroll()
nameIconButtons()
capturePendingJoin()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AuthGate>{(account) => <App account={account} />}</AuthGate>
  </StrictMode>,
)
