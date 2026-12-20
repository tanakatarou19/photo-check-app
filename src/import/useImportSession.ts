import { useSyncExternalStore } from 'react'
import { importSession } from './session'

export function useImportSession() {
  return useSyncExternalStore(importSession.subscribe, importSession.getSnapshot)
}
