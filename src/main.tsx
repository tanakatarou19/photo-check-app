import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { markInterruptedChecks } from './db/recovery'

// 前回の強制終了などで中断した検査を記録してから画面を出す
await Promise.race([markInterruptedChecks().catch(() => 0), new Promise((r) => setTimeout(r, 2000))])

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
