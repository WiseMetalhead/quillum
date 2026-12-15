import type { ManuscriptSpaceView } from './features/books/ManuscriptSpace'
import type { AppSection, User, WorkspaceKind } from './types'

export const MANUSCRIPTS_PATH = '/manuscripts'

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
  const match = path.match(/^\/manuscripts\/series\/([0-9a-f-]{36})\/?$/i)
  return match ? { seriesId: match[1] } : null
}

export function authorWorkspaceRequiredForPath(path: string) {
  const canonicalPath = canonicalAppPath(path)
  if (canonicalPath === '/ideas' || canonicalPath === '/feed' || seriesRouteFromPath(canonicalPath)) {
    return true
  }
  const route = manuscriptRouteFromPath(canonicalPath)
  return Boolean(route && route.view !== 'editor')
}

export function authenticatedAppPath(
  path: string,
  user: Pick<User, 'isSuperuser' | 'feedEnabled'>,
  workspace: WorkspaceKind,
) {
  const canonicalPath = canonicalAppPath(path)
  if (canonicalPath === '/settings' || (canonicalPath === '/admin' && user.isSuperuser)) {
    return canonicalPath
  }

  const manuscript = manuscriptRouteFromPath(canonicalPath)
  if (workspace === 'editor') {
    return manuscript ? `${MANUSCRIPTS_PATH}/${manuscript.manuscriptId}/editor` : MANUSCRIPTS_PATH
  }
  if (
    manuscript || seriesRouteFromPath(canonicalPath)
    || canonicalPath === '/ideas' || (canonicalPath === '/feed' && user.feedEnabled)
  ) {
    return canonicalPath
  }
  return MANUSCRIPTS_PATH
}

export function sectionFromPath(path: string): AppSection {
  if (path === '/settings') return 'settings'
  if (path === '/admin') return 'admin'
  if (path === '/ideas') return 'ideas'
  if (path === '/feed') return 'feed'
  return 'manuscripts'
}
