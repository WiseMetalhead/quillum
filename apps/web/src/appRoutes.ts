import type { ManuscriptSpaceView } from './features/books/ManuscriptSpace'
import type { AppSection, User } from './types'

export const MANUSCRIPTS_PATH = '/manuscripts'

export function isDefaultEntryPath(path: string) {
  return ['/', '/workspace', '/workspace/', '/login', '/registration', '/forgot-password'].includes(path)
}

function manuscriptStartPath(user: Pick<User, 'startPage' | 'lastOpenedManuscript'>) {
  const recent = user.startPage === 'last_manuscript' ? user.lastOpenedManuscript : null
  if (!recent) return MANUSCRIPTS_PATH
  return `${MANUSCRIPTS_PATH}/${recent.id}${recent.accessMode === 'editor' ? '/editor' : ''}`
}

export function canonicalAppPath(path: string) {
  if (['/', '/workspace', '/workspace/', '/books', '/books/', '/manuscripts/'].includes(path)) {
    return MANUSCRIPTS_PATH
  }
  if (path.startsWith('/books/')) {
    return path.replace(/^\/books/, MANUSCRIPTS_PATH)
  }
  return path
}

export function manuscriptRouteFromPath(path: string) {
  const match = path.match(/^\/manuscripts\/([0-9a-f-]{36})(?:\/(planner|boards|glossary|editor))?\/?$/i)
  if (!match) return null
  return {
    manuscriptId: match[1],
    view: (match[2] || 'dashboard') as ManuscriptSpaceView,
  }
}

export function seriesRouteFromPath(path: string) {
  const match = path.match(/^\/manuscripts\/series\/([0-9a-f-]{36})(?:\/(glossary))?\/?$/i)
  if (!match) return null
  return {
    seriesId: match[1],
    view: match[2] ? 'glossary' as const : 'books' as const,
  }
}

export function authenticatedAppPath(
  path: string,
  user: Pick<User, 'isSuperuser' | 'feedEnabled' | 'authorWorkspaceEnabled'>,
) {
  const canonicalPath = canonicalAppPath(path)
  if (canonicalPath === '/settings' || (canonicalPath === '/admin' && user.isSuperuser)) {
    return canonicalPath
  }

  const manuscript = manuscriptRouteFromPath(canonicalPath)
  if (manuscript) return canonicalPath
  if (!user.authorWorkspaceEnabled) return MANUSCRIPTS_PATH
  if (
    seriesRouteFromPath(canonicalPath)
    || canonicalPath === '/ideas' || (canonicalPath === '/feed' && user.feedEnabled)
  ) {
    return canonicalPath
  }
  return MANUSCRIPTS_PATH
}

export function authenticatedEntryPath(
  { pathname, search, hash }: Pick<Location, 'pathname' | 'search' | 'hash'>,
  user: Pick<User, 'isSuperuser' | 'feedEnabled' | 'authorWorkspaceEnabled' | 'startPage' | 'lastOpenedManuscript'>,
) {
  const authPage = ['/login', '/registration', '/forgot-password'].includes(pathname)
  if (isDefaultEntryPath(pathname) && (authPage || (!search && !hash))) {
    return manuscriptStartPath(user)
  }
  return authenticatedAppPath(pathname, user)
}

export function notificationDestination(path: string, origin: string) {
  const url = new URL(path, origin)
  url.searchParams.delete('workspace')
  return `${url.pathname}${url.search}${url.hash}`
}

export function sectionFromPath(path: string): AppSection {
  if (path === '/settings') return 'settings'
  if (path === '/admin') return 'admin'
  if (path === '/ideas') return 'ideas'
  if (path === '/feed') return 'feed'
  return 'manuscripts'
}
