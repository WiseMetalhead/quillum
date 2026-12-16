import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import {
  MANUSCRIPTS_PATH,
  authenticatedAppPath,
  authenticatedEntryPath,
  authorWorkspaceRequiredForPath,
  canonicalAppPath,
  sectionFromPath,
  seriesRouteFromPath,
  workspaceStartPath,
} from '../src/appRoutes.ts'

const writer = { feedEnabled: true, isSuperuser: false }
const editor = { feedEnabled: false, isSuperuser: false }
const manuscriptId = 'c85ee872-a0a2-4c0c-824c-6e9a326d483e'

test('both workspaces land on Manuscripts, including from the old home URL', () => {
  for (const path of ['/', '/workspace', '/workspace/', '/books', '/manuscripts/']) {
    assert.equal(canonicalAppPath(path), MANUSCRIPTS_PATH)
  }
  for (const path of ['/', '/workspace', '/login', '/registration', '/forgot-password', '/manuscripts']) {
    assert.equal(authenticatedAppPath(path, writer, 'author'), MANUSCRIPTS_PATH)
    assert.equal(authenticatedAppPath(path, editor, 'editor'), MANUSCRIPTS_PATH)
  }
  assert.equal(sectionFromPath(MANUSCRIPTS_PATH), 'manuscripts')
})

test('library landing retains explicit routes available in the active workspace', () => {
  const overview = `/manuscripts/${manuscriptId}`
  const editorPath = `${overview}/editor`
  for (const path of [overview, `${overview}/boards`, editorPath, '/ideas', '/feed', '/settings']) {
    assert.equal(authenticatedAppPath(path, writer, 'author'), path)
  }
  assert.equal(authenticatedAppPath(`/books/${manuscriptId}/boards`, writer, 'author'), `${overview}/boards`)
  assert.equal(authenticatedAppPath(`${overview}/boards`, editor, 'editor'), editorPath)
  assert.equal(authenticatedAppPath(editorPath, editor, 'editor'), editorPath)
  assert.equal(authenticatedAppPath('/settings', editor, 'editor'), '/settings')
  assert.equal(authenticatedAppPath('/admin', { ...editor, isSuperuser: true }, 'editor'), '/admin')
  for (const path of ['/ideas', '/feed', '/admin', `/manuscripts/series/${manuscriptId}`]) {
    assert.equal(authenticatedAppPath(path, editor, 'editor'), MANUSCRIPTS_PATH)
  }
  assert.equal(authorWorkspaceRequiredForPath(`/books/${manuscriptId}/boards`), true)
  assert.equal(authorWorkspaceRequiredForPath(editorPath), false)
  assert.equal(authorWorkspaceRequiredForPath('/workspace'), false)
})

test('the Series Glossary has a direct Author route without a manuscript context', () => {
  const series = `/manuscripts/series/${manuscriptId}`
  const glossary = `${series}/glossary`
  assert.deepEqual(seriesRouteFromPath(series), { seriesId: manuscriptId, view: 'books' })
  assert.deepEqual(seriesRouteFromPath(`${glossary}/`), { seriesId: manuscriptId, view: 'glossary' })
  assert.equal(authenticatedAppPath(glossary, writer, 'author'), glossary)
  assert.equal(authenticatedAppPath(glossary, editor, 'editor'), MANUSCRIPTS_PATH)
  assert.equal(authorWorkspaceRequiredForPath(glossary), true)
})

test('only neutral entry uses the known manuscript in the active workspace', () => {
  const grantedId = 'c3d2539a-3cae-423e-ad6d-3419aaa2114e'
  const user = {
    ...writer,
    startPage: 'last_manuscript' as const,
    lastOpenedManuscripts: { author: manuscriptId, editor: grantedId },
  }
  const target = (pathname: string, search = '', hash = '') => ({ pathname, search, hash })

  assert.equal(authenticatedEntryPath(target('/login'), user, 'author'), `/manuscripts/${manuscriptId}`)
  assert.equal(authenticatedEntryPath(target('/'), user, 'editor'), `/manuscripts/${grantedId}/editor`)
  assert.equal(workspaceStartPath(user, 'editor'), `/manuscripts/${grantedId}/editor`)
  assert.equal(workspaceStartPath({ ...user, startPage: 'manuscripts' }, 'author'), MANUSCRIPTS_PATH)
  assert.equal(workspaceStartPath({ ...user, lastOpenedManuscripts: { author: manuscriptId, editor: null } }, 'editor'), MANUSCRIPTS_PATH)
  assert.equal(authenticatedEntryPath(target('/manuscripts'), user, 'author'), MANUSCRIPTS_PATH)
  assert.equal(authenticatedEntryPath(target('/settings', '?tab=account'), user, 'author'), '/settings')
  assert.equal(authenticatedEntryPath(target(`/manuscripts/${grantedId}/boards`), user, 'author'), `/manuscripts/${grantedId}/boards`)
})

test('installed app uses the neutral entry and offline retry opens the library', async () => {
  const [manifest, offlinePage, app, navigation] = await Promise.all([
    readFile(new URL('../public/manifest.webmanifest', import.meta.url), 'utf8'),
    readFile(new URL('../public/offline.html', import.meta.url), 'utf8'),
    readFile(new URL('../src/App.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../src/api/navigationData.ts', import.meta.url), 'utf8'),
  ])
  assert.equal(JSON.parse(manifest).start_url, '/')
  assert.match(offlinePage, /href="\/manuscripts"/)
  assert.doesNotMatch(app, /app\.workspace|<EditorDashboardPage|<DashboardPage/)
  assert.doesNotMatch(navigation, /dashboard\/(stats|recent-work|useful-links)/)
})

test('the manuscript arrow switches inline navigation without following a route', async () => {
  const app = await readFile(new URL('../src/App.tsx', import.meta.url), 'utf8')
  const navigation = app.match(/<nav\s+className="primaryNav manuscriptNav"[\s\S]*?<\/nav>/)?.[0]
  assert.ok(navigation)
  const switchButton = navigation.match(/<button\s+ref=\{navigationSwitchRef\}[\s\S]*?<\/button>/)?.[0]
  assert.ok(switchButton)
  assert.match(switchButton, /disabled=\{editorOfflineMode\}/)
  assert.match(switchButton, /aria-expanded=\{showMainNavigation\}/)
  assert.match(switchButton, /setShowMainNavigation\(\(visible\) => !visible\)/)
  assert.doesNotMatch(switchButton, /aria-haspopup|openSection|openManuscriptView|history\./)
  assert.match(navigation, /id="manuscript-main-navigation"\s+className="[^"]+"\s+inert=\{!showMainNavigation\}\s*>\s*\{mainNavigationItems\}/)
  assert.match(navigation, /className="manuscriptNavGroup" inert=\{showMainNavigation\}/)
})
