import { useSyncExternalStore } from 'react'

const storageKey = 'quillum.glossary-overview-collapsed'
const changeEvent = 'quillum:glossary-overview-collapsed'
let inMemoryCollapsed = false

function getCollapsed() {
  try {
    return window.localStorage.getItem(storageKey) === 'true'
  } catch {
    return inMemoryCollapsed
  }
}

function subscribe(notify: () => void) {
  function fromStorage(event: StorageEvent) {
    if (event.key === storageKey || event.key === null) notify()
  }
  window.addEventListener('storage', fromStorage)
  window.addEventListener(changeEvent, notify)
  return () => {
    window.removeEventListener('storage', fromStorage)
    window.removeEventListener(changeEvent, notify)
  }
}

export function setGlossaryOverviewCollapsed(collapsed: boolean) {
  if (getCollapsed() === collapsed) return
  inMemoryCollapsed = collapsed
  try {
    window.localStorage.setItem(storageKey, String(collapsed))
  } catch {
    // The preference remains available for the current page session.
  }
  window.dispatchEvent(new Event(changeEvent))
}

export function useGlossaryOverviewCollapsed() {
  return useSyncExternalStore(subscribe, getCollapsed)
}
