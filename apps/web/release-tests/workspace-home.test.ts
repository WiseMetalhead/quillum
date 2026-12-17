import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import {
  MANUSCRIPTS_PATH,
  authenticatedAppPath,
  authenticatedEntryPath,
  canonicalAppPath,
  sectionFromPath,
  seriesRouteFromPath,
} from '../src/appRoutes.ts'

import { manuscriptLibrarySectionFromHistory } from '../src/features/books/manuscriptLibraryNavigation.ts'

const writer = { feedEnabled: true, isSuperuser: false, authorWorkspaceEnabled: true }
const editor = { feedEnabled: false, isSuperuser: false, authorWorkspaceEnabled: false }
const manuscriptId = 'c85ee872-a0a2-4c0c-824c-6e9a326d483e'

test('both roles land on Manuscripts, including from the old home URL', () => {
  for (const path of ['/', '/workspace', '/workspace/', '/books', '/manuscripts/']) {
    assert.equal(canonicalAppPath(path), MANUSCRIPTS_PATH)
  }
  for (const path of ['/', '/workspace', '/login', '/registration', '/forgot-password', '/manuscripts']) {
    assert.equal(authenticatedAppPath(path, writer), MANUSCRIPTS_PATH)
    assert.equal(authenticatedAppPath(path, editor), MANUSCRIPTS_PATH)
  }
  assert.equal(sectionFromPath(MANUSCRIPTS_PATH), 'manuscripts')
})

test('manuscript routes reach permission resolution for either role', () => {
  const overview = `/manuscripts/${manuscriptId}`
  const editorPath = `${overview}/editor`
  for (const path of [overview, `${overview}/boards`, editorPath, '/ideas', '/feed', '/settings']) {
    assert.equal(authenticatedAppPath(path, writer), path)
  }
  assert.equal(authenticatedAppPath(`/books/${manuscriptId}/boards`, writer), `${overview}/boards`)
  assert.equal(authenticatedAppPath(`${overview}/boards`, editor), `${overview}/boards`)
  assert.equal(authenticatedAppPath(editorPath, editor), editorPath)
  assert.equal(authenticatedAppPath('/settings', editor), '/settings')
  assert.equal(authenticatedAppPath('/admin', { ...editor, isSuperuser: true }), '/admin')
  for (const path of ['/ideas', '/feed', '/admin', `/manuscripts/series/${manuscriptId}`]) {
    assert.equal(authenticatedAppPath(path, editor), MANUSCRIPTS_PATH)
  }
})

test('the Series Glossary has a direct Author route without a manuscript context', () => {
  const series = `/manuscripts/series/${manuscriptId}`
  const glossary = `${series}/glossary`
  assert.deepEqual(seriesRouteFromPath(series), { seriesId: manuscriptId, view: 'books' })
  assert.deepEqual(seriesRouteFromPath(`${glossary}/`), { seriesId: manuscriptId, view: 'glossary' })
  assert.equal(authenticatedAppPath(glossary, writer), glossary)
  assert.equal(authenticatedAppPath(glossary, editor), MANUSCRIPTS_PATH)
})

test('Manuscripts restores the category of each navigation entry and defaults direct links to All', async () => {
  for (const section of ['all', 'oneshot', 'book', 'series']) {
    assert.equal(manuscriptLibrarySectionFromHistory({ librarySection: section }), section)
  }
  assert.equal(manuscriptLibrarySectionFromHistory(null), 'all')
  assert.equal(manuscriptLibrarySectionFromHistory({ librarySection: 'invalid' }), 'all')

  const app = await readFile(new URL('../src/App.tsx', import.meta.url), 'utf8')
  const openSeries = app.slice(app.indexOf('  function openSeries('), app.indexOf('  function openManuscriptView('))
  assert.match(openSeries, /pushState\(\{ librarySection: manuscriptLibrarySection \}/)
  assert.doesNotMatch(openSeries, /setManuscriptLibrarySection/)
  assert.match(app, /replaceState\(\{ \.\.\.window.history.state, librarySection: nextSection \}/)
  assert.match(app, /onBack=\{\(\) => openSection\('manuscripts'\)\}/)
})

test('opening the Series Glossary does not wait for article editing assets or the link picker', async () => {
  const [app, glossary, icons, styles] = await Promise.all([
    readFile(new URL('../src/App.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../src/features/books/GlossaryPage.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../src/features/books/GlossaryCategoryIcon.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../src/features/books/GlossaryPage.css', import.meta.url), 'utf8'),
  ])
  assert.match(app, /<SeriesGlossaryBoundary[\s\S]*glossary\.backToSeries/)
  assert.match(glossary, /lazy\(\(\) => import\('\.\/GlossaryArticleDocument'\)/)
  assert.match(glossary, /if \(!needsArticleOptions\) return[\s\S]*fetchArticleOptions\(signal\)/)
  assert.match(glossary, /void fetchScope\(signal\)/)
  assert.match(glossary, /void fetchArticles\(1, signal\)/)
  assert.doesNotMatch(icons, /^import .+ from '~icons\/game-icons\//m)
  assert.match(styles, /\.glossaryPageLoadState \{/)
})

test('neutral entry uses the account-wide last manuscript and honors its access mode', () => {
  const grantedId = 'c3d2539a-3cae-423e-ad6d-3419aaa2114e'
  const user = {
    ...writer,
    startPage: 'last_manuscript' as const,
    lastOpenedManuscript: { id: manuscriptId, accessMode: 'owner' as const },
  }
  const lastShared = { ...user, lastOpenedManuscript: { id: grantedId, accessMode: 'editor' as const } }
  const target = (pathname: string, search = '', hash = '') => ({ pathname, search, hash })

  assert.equal(authenticatedEntryPath(target('/login'), user), `/manuscripts/${manuscriptId}`)
  assert.equal(authenticatedEntryPath(target('/'), lastShared), `/manuscripts/${grantedId}/editor`)
  assert.equal(authenticatedEntryPath(target('/workspace'), { ...user, lastOpenedManuscript: null }), MANUSCRIPTS_PATH)
  assert.equal(authenticatedEntryPath(target('/'), { ...user, startPage: 'manuscripts' }), MANUSCRIPTS_PATH)
  assert.equal(authenticatedEntryPath(target('/manuscripts'), user), MANUSCRIPTS_PATH)
  assert.equal(authenticatedEntryPath(target('/settings', '?tab=account'), user), '/settings')
  assert.equal(authenticatedEntryPath(target(`/manuscripts/${grantedId}/boards`), user), `/manuscripts/${grantedId}/boards`)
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
