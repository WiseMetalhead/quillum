import { useSyncExternalStore } from 'react'

export type ManuscriptView = 'cards' | 'list'

const storageKey = 'quillum.manuscript-view'
const changeEvent = 'quillum:manuscript-view'
let unsavedView: ManuscriptView | null = null

function getView(): ManuscriptView {
  if (unsavedView !== null) return unsavedView
  try {
    return window.localStorage.getItem(storageKey) === 'list' ? 'list' : 'cards'
  } catch {
    return 'cards'
  }
}

function subscribe(notify: () => void) {
  function onStorage(event: StorageEvent) {
    if (event.key === storageKey || event.key === null) notify()
  }
  window.addEventListener(changeEvent, notify)
  window.addEventListener('storage', onStorage)
  return () => {
    window.removeEventListener(changeEvent, notify)
    window.removeEventListener('storage', onStorage)
  }
}

function setView(view: ManuscriptView) {
  try {
    window.localStorage.setItem(storageKey, view)
    unsavedView = null
  } catch {
    unsavedView = view
  }
  window.dispatchEvent(new Event(changeEvent))
}

export function useManuscriptView() {
  return [useSyncExternalStore(subscribe, getView), setView] as const
}
