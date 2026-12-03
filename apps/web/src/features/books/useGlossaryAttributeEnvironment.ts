import { useSyncExternalStore } from 'react'

const mobileQuery = '(max-width: 520px)'

function subscribeMobile(callback: () => void) {
  const query = window.matchMedia(mobileQuery)
  query.addEventListener('change', callback)
  return () => query.removeEventListener('change', callback)
}

const wideArticleQuery = '(min-width: 761px)'

function subscribeWideArticle(callback: () => void) {
  const query = window.matchMedia(wideArticleQuery)
  query.addEventListener('change', callback)
  return () => query.removeEventListener('change', callback)
}

export function useGlossaryWideArticle() {
  return useSyncExternalStore(subscribeWideArticle, () => window.matchMedia(wideArticleQuery).matches)
}

function subscribeOnline(callback: () => void) {
  window.addEventListener('online', callback)
  window.addEventListener('offline', callback)
  return () => {
    window.removeEventListener('online', callback)
    window.removeEventListener('offline', callback)
  }
}

export function useGlossaryAttributeMobile() {
  return useSyncExternalStore(subscribeMobile, () => window.matchMedia(mobileQuery).matches)
}

export function useGlossaryAttributeOnline() {
  return useSyncExternalStore(subscribeOnline, () => navigator.onLine)
}
