import { lazy, Suspense, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { CustomSelect } from '../shared/CustomSelect'
import type { TFunction } from 'i18next'
import { useTranslation } from 'react-i18next'
import { TadpoleLoadingState } from '../shared/TadpoleLoadingState'
import { API_BASE, apiQuery, apiRequest } from '../../api/client'
import { Icon } from '../../icons/Icon'
import type { ManuscriptAccessMode, UserTierPayload } from '../../types'
import { PrivateImage } from '../shared/PrivateImage'
import { AddToSeriesDialog } from './AddToSeriesDialog'
import { CreateOneShotDialog } from './CreateOneShotDialog'
import { CreateBookDialog } from './CreateBookDialog'
import { ContinueWriting } from './ContinueWriting'
import { DeleteManuscriptDialog } from './DeleteManuscriptDialog'
import { DeleteSeriesDialog } from './DeleteSeriesDialog'
import { EditManuscriptDialog } from './EditManuscriptDialog'
import { ManuscriptExportDialog } from './ManuscriptExportDialog'
import { ManuscriptDrawerDialog } from './ManuscriptDrawerDialog'
import { ManuscriptEditorAccessDialog } from './ManuscriptEditorAccessDialog'
import { EditorialAccessBadge, ReviewShareBadges } from './ManuscriptAccessBadges'
import { ManuscriptIdentityAvatar } from './ManuscriptIdentityAvatar'
import type { AvailableManuscript, LibraryItem, Manuscript, Series } from './ManuscriptTypes'
import { ManuscriptStatusChip } from './ManuscriptStatusChip'
import { ContextActionMenuButton } from '../shared/ContextActionMenu'
import type { LibraryAction } from '../shared/MobileLibraryActionSheet'
import { ContextualSearchFilterChip } from '../dashboard/ContextualSearchFilterChip'
import { useContextualPageSearch } from '../dashboard/useContextualWorkspaceSearch'
import { usePersistentSidebarState } from '../shared/usePersistentSidebarState'
import { MobileLibraryQueryControls } from './MobileLibraryQueryControls'
import { ManuscriptListColumns, ManuscriptListRow } from './ManuscriptListRow'
import { ManuscriptViewSwitch } from './ManuscriptViewSwitch'
import { ManuscriptLibrarySidebar } from './ManuscriptLibrarySidebar'
import { useManuscriptView, type ManuscriptView } from './useManuscriptView'
import {
  manuscriptLibrarySectionIcon,
  manuscriptLibrarySectionLabel,
  editorManuscriptLibrarySections,
  manuscriptLibrarySections,
} from './manuscriptLibraryNavigation'
import type { ManuscriptLibrarySection } from './manuscriptLibraryNavigation'
import { SeriesDialog } from './SeriesDialog'
import './ManuscriptsPage.css'

const ReviewShareDialog = lazy(() => import('./ReviewShareDialog').then((module) => ({ default: module.ReviewShareDialog })))

type ManuscriptsPageProps = {
  canOwn: boolean
  canEdit: boolean
  onMessage: (message: string) => void
  onError: (error: string) => void
  onOpen: (manuscriptId: string, mode: ManuscriptAccessMode) => void
  onContinueWriting: (manuscriptId: string, itemId: string | null) => void
  onOpenSeries: (seriesId: string) => void
  activeSection: ManuscriptLibrarySection
  onSelectSection: (section: ManuscriptLibrarySection) => void
}

type SortOrder = 'updated' | 'created' | 'title'
type SourceFilter = 'all' | 'owner' | 'editor'
type ManuscriptFilter = ManuscriptLibrarySection

export function ManuscriptsPage({
  canOwn,
  canEdit,
  onMessage,
  onError,
  onOpen,
  onContinueWriting,
  onOpenSeries,
  activeSection,
  onSelectSection,
}: ManuscriptsPageProps) {
  const { t, i18n } = useTranslation()
  const editorMode = !canOwn
  const [ownedItems, setOwnedItems] = useState<LibraryItem[]>([])
  const [grantedItems, setGrantedItems] = useState<AvailableManuscript[]>([])
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>('all')
  const sources = canOwn && canEdit ? sourceFilter : canOwn ? 'owner' : 'editor'
  const items = useMemo(() => {
    if (sources === 'owner') return ownedItems
    if (sources === 'editor') return grantedItems
    return [...ownedItems, ...grantedItems]
  }, [grantedItems, ownedItems, sources])
  const [loading, setLoading] = useState(true)
  const [sortOrder, setSortOrder] = useState<SortOrder>('updated')
  const [view, setView] = useManuscriptView()
  const [continueWritingRevision, setContinueWritingRevision] = useState(0)
  const [coverUploadLimitBytes, setCoverUploadLimitBytes] = useState<number | null>(null)
  const [newMenuOpen, setNewMenuOpen] = useState(false)
  const [createDialogOpen, setCreateDialogOpen] = useState(false)
  const [createBookDialogOpen, setCreateBookDialogOpen] = useState(false)
  const [createSeriesDialogOpen, setCreateSeriesDialogOpen] = useState(false)
  const [editing, setEditing] = useState<LibraryItem | null>(null)
  const [deleting, setDeleting] = useState<LibraryItem | null>(null)
  const [addingToSeries, setAddingToSeries] = useState<Manuscript | null>(null)
  const [exporting, setExporting] = useState<Manuscript | null>(null)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [puttingInDrawerId, setPuttingInDrawerId] = useState<string | null>(null)
  const [editorAccess, setEditorAccess] = useState<Manuscript | null>(null)
  const [reviewLinksFor, setReviewLinksFor] = useState<string | null>(null)
  const [sidebarCollapsed, toggleSidebar, sidebarPreviewProps] = usePersistentSidebarState()
  const {
    query: search,
    setQuery: setSearch,
    publishResults: publishContextualSearchResults,
  } = useContextualPageSearch({
    key: 'manuscripts',
    label: t('manuscripts.contextSearchLabel', {
      section: manuscriptLibrarySectionLabel(activeSection, t),
    }),
    placeholder: t('manuscripts.contextSearchPlaceholder'),
    emptyMessage: t('manuscripts.noMatches'),
  })
  const menuRef = useRef<HTMLDivElement>(null)
  const mobileMenuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let active = true
    async function loadGranted() {
      const payload = await apiQuery<{ items: AvailableManuscript[] }>('/api/editor/manuscripts/', {
        onBackgroundUpdate: (next) => {
          if (active) setGrantedItems(next.items)
        },
      })
      if (active) setGrantedItems(payload.items)
    }
    async function loadOwned() {
      const [oneShots, books, series, tier] = await Promise.all([
        apiQuery<{ items: Manuscript[] }>('/api/manuscripts/oneshots/', {
          onBackgroundUpdate: (payload) => {
            if (active) setOwnedItems((current) => [
              ...payload.items,
              ...current.filter((item) => item.kind !== 'oneshot'),
            ])
          },
        }),
        apiQuery<{ items: Manuscript[] }>('/api/manuscripts/books/', {
          onBackgroundUpdate: (payload) => {
            if (active) setOwnedItems((current) => [
              ...current.filter((item) => item.kind !== 'book'),
              ...payload.items,
            ])
          },
        }),
        apiQuery<{ items: Series[] }>('/api/manuscripts/series/', {
          onBackgroundUpdate: (payload) => {
            if (active) setOwnedItems((current) => [
              ...current.filter((item) => item.kind !== 'series'),
              ...payload.items,
            ])
          },
        }),
        apiQuery<{ tier: UserTierPayload }>('/api/auth/tier/', {
          onBackgroundUpdate: (payload) => {
            if (active) {
              setCoverUploadLimitBytes(
                payload.tier.quotas.find(
                  (quota) => quota.key === 'image_upload_bytes',
                )?.limit ?? null,
              )
            }
          },
        }).catch(() => null),
      ])
      if (active) {
        setOwnedItems([...oneShots.items, ...books.items, ...series.items])
        setCoverUploadLimitBytes(
          tier?.tier.quotas.find((quota) => quota.key === 'image_upload_bytes')?.limit ?? null,
        )
      }
    }

    async function load() {
      const [ownerResult, editorResult] = await Promise.allSettled([
        canOwn ? loadOwned() : Promise.resolve(),
        canEdit ? loadGranted() : Promise.resolve(),
      ])
      if (!active) return
      const failed = ownerResult.status === 'rejected' ? ownerResult : editorResult
      if (failed.status === 'rejected') {
        onError(failed.reason instanceof Error
          ? failed.reason.message
          : i18n.t(failed === ownerResult ? 'manuscripts.loadFailed' : 'editorManuscripts.loadFailed'))
      }
      setLoading(false)
    }
    void load()
    return () => {
      active = false
    }
  }, [canEdit, canOwn, i18n, onError])

  useEffect(() => {
    if (editorMode && activeSection === 'series') onSelectSection('all')
  }, [activeSection, editorMode, onSelectSection])

  useEffect(() => {
    if (!newMenuOpen) {
      return
    }
    function closeMenu(event: MouseEvent) {
      if (
        !menuRef.current?.contains(event.target as Node)
        && !mobileMenuRef.current?.contains(event.target as Node)
      ) {
        setNewMenuOpen(false)
      }
    }
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setNewMenuOpen(false)
      }
    }
    document.addEventListener('mousedown', closeMenu)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('mousedown', closeMenu)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [newMenuOpen])

  const visibleItems = useMemo(() => {
    const locale = i18n.resolvedLanguage ?? 'en'
    const query = search.trim().toLocaleLowerCase(locale)
    const categoryItems = activeSection === 'all'
      ? items
      : items.filter((item) => item.kind === activeSection)
    const filtered = query
      ? categoryItems.filter((item) =>
          `${item.title}\n${item.synopsis}`.toLocaleLowerCase(locale).includes(query),
        )
      : [...categoryItems]
    return filtered.sort((left, right) => {
      if (sortOrder === 'title') {
        return left.title.localeCompare(right.title, locale)
      }
      const leftDate = Date.parse(sortOrder === 'created' ? left.createdAt : left.updatedAt)
      const rightDate = Date.parse(sortOrder === 'created' ? right.createdAt : right.updatedAt)
      return rightDate - leftDate
    })
  }, [activeSection, i18n.resolvedLanguage, items, search, sortOrder])

  const contextualSearchResults = useMemo(() => visibleItems.slice(0, 5).map((item) => ({
    key: `${item.kind}:${item.id}`,
    globalKey: item.kind === 'series' ? undefined : `manuscript:${item.id}`,
    title: item.title,
    meta: kindLabel(item, t),
    icon: filterIcon(item.kind),
    onSelect: () => item.kind === 'series' ? onOpenSeries(item.id) : onOpen(item.id, 'author' in item ? 'editor' : 'owner'),
  })), [onOpen, onOpenSeries, t, visibleItems])

  useEffect(() => {
    publishContextualSearchResults(contextualSearchResults, visibleItems.length)
  }, [contextualSearchResults, publishContextualSearchResults, visibleItems.length])

  const filterCounts = useMemo(() => ({
    all: items.length,
    oneshot: items.filter((item) => item.kind === 'oneshot').length,
    book: items.filter((item) => item.kind === 'book').length,
    series: items.filter((item) => item.kind === 'series').length,
  }), [items])

  function renderSourceFilter(mobile = false, focusable = true) {
    if (!canOwn || !canEdit) return null
    return (
      <label className={mobile ? 'mobileLibrarySortField' : 'manuscriptSort'}>
        <span className="srOnly">{t('manuscripts.sourceFilter')}</span>
        <CustomSelect
          aria-label={t('manuscripts.sourceFilter')}
          value={sourceFilter}
          tabIndex={focusable ? 0 : -1}
          onChange={(event) => setSourceFilter(event.target.value as SourceFilter)}
        >
          <option value="all">{t('manuscripts.sourceAll')}</option>
          <option value="owner">{t('manuscripts.sourceOwner')}</option>
          <option value="editor">{t('manuscripts.sourceEditor')}</option>
        </CustomSelect>
      </label>
    )
  }

  function openCreateDialog() {
    setNewMenuOpen(false)
    setCreateDialogOpen(true)
  }

  function openCreateBookDialog() {
    setNewMenuOpen(false)
    setCreateBookDialogOpen(true)
  }

  function openCreateSeriesDialog() {
    setNewMenuOpen(false)
    setCreateSeriesDialogOpen(true)
  }

  const updateEditorCount = useCallback((manuscriptId: string, count: number) => {
    setOwnedItems((current) => current.map((item) => (
      item.kind !== 'series' && item.id === manuscriptId && item.editorGrantCount !== count
        ? { ...item, editorGrantCount: count }
        : item
    )))
  }, [])

  function handleCreated(manuscript: Manuscript) {
    setOwnedItems((current) => [manuscript, ...current])
    setCreateDialogOpen(false)
    onMessage(t(manuscript.kind === 'book' ? 'manuscripts.bookCreated' : 'manuscripts.oneShotCreated'))
  }

  function handleSaved(manuscript: Manuscript) {
    setOwnedItems((current) => current.map((item) => (
      item.kind !== 'series' && item.id === manuscript.id ? manuscript : item
    )))
    setContinueWritingRevision((revision) => revision + 1)
    setEditing(null)
    onMessage(t(manuscript.kind === 'book' ? 'manuscripts.bookUpdated' : 'manuscripts.oneShotUpdated'))
  }

  function handleSeriesSaved(series: Series) {
    if (createSeriesDialogOpen) {
      setOwnedItems((current) => [series, ...current])
      setCreateSeriesDialogOpen(false)
      onMessage(t('manuscripts.seriesCreated'))
      onOpenSeries(series.id)
      return
    }
    setOwnedItems((current) => current.map((item) => (
      item.kind === 'series' && item.id === series.id ? series : item
    )))
    setEditing(null)
    onMessage(t('manuscripts.seriesUpdated'))
  }

  function handleDeleted(manuscript: Manuscript) {
    setOwnedItems((current) => current.filter((item) => (
      item.kind === 'series' || item.id !== manuscript.id
    )))
    setContinueWritingRevision((revision) => revision + 1)
    setDeleting(null)
    onMessage(t(manuscript.kind === 'book' ? 'manuscripts.bookDeleted' : 'manuscripts.oneShotDeleted'))
  }

  function handleSeriesDeleted(series: Series, detachedBooks: Manuscript[]) {
    setOwnedItems((current) => [
      ...detachedBooks,
      ...current.filter((item) => (
        !(item.kind === 'series' && item.id === series.id)
      )),
    ])
    setDeleting(null)
    onMessage(t('manuscripts.seriesDeleted'))
  }

  function handleAddedToSeries(book: Manuscript, series: Series) {
    setOwnedItems((current) => current
      .filter((item) => item.kind === 'series' || item.id !== book.id)
      .map((item) => (
        item.kind === 'series' && item.id === series.id ? series : item
      )))
    setAddingToSeries(null)
    onMessage(t('manuscripts.addedToSeries', { title: series.title }))
  }

  async function putInDrawer(item: LibraryItem) {
    if (puttingInDrawerId !== null) return
    setPuttingInDrawerId(item.id)
    try {
      const path = item.kind === 'series'
        ? `/api/manuscripts/drawer/series/${item.id}/`
        : `/api/manuscripts/drawer/manuscripts/${item.id}/`
      await apiRequest(path, { method: 'PUT' })
      setOwnedItems((current) => current.filter((candidate) => (
        candidate.kind !== item.kind || candidate.id !== item.id
      )))
      setContinueWritingRevision((revision) => revision + 1)
      onMessage(t('manuscripts.putInDrawerSuccess', { title: item.title }))
    } catch (error) {
      onError(error instanceof Error ? error.message : t('manuscripts.putInDrawerFailed'))
    } finally {
      setPuttingInDrawerId(null)
    }
  }

  return (
    <div className={`manuscriptsPage sidebarPage collapsibleSidebarPage ${sidebarCollapsed ? 'sidebarCollapsed' : ''}`.trim()}>
      <ManuscriptLibrarySidebar
        activeSection={activeSection}
        counts={filterCounts}
        onSelectSection={onSelectSection}
        onOpenDrawer={() => setDrawerOpen(true)}
        collapsed={sidebarCollapsed}
        onToggle={toggleSidebar}
        previewProps={sidebarPreviewProps}
        editorMode={editorMode}
      />
      <main className="manuscriptPanel manuscriptLibraryMain" aria-labelledby="manuscripts-heading">
        <div className="manuscriptToolbar">
          <h1 id="manuscripts-heading">
            {manuscriptLibrarySectionLabel(activeSection, t)}
          </h1>

          <div className="manuscriptControls">
            <ContextualSearchFilterChip query={search} onClear={() => setSearch('')} />
            {renderSourceFilter()}
            <label className="manuscriptSort">
              <span className="srOnly">{t('manuscripts.sort')}</span>
              <CustomSelect
                value={sortOrder}
                onChange={(event) => setSortOrder(event.target.value as SortOrder)}
              >
                <option value="updated">{t('manuscripts.recentlyUpdated')}</option>
                <option value="created">{t('manuscripts.recentlyCreated')}</option>
                <option value="title">{t('manuscripts.titleAscending')}</option>
              </CustomSelect>
            </label>
            <ManuscriptViewSwitch view={view} onChange={setView} />
            {!editorMode && <div className="newManuscript" ref={menuRef}>
              <button
                type="button"
                className="newManuscriptButton booksButton"
                aria-haspopup="menu"
                aria-expanded={newMenuOpen}
                onClick={() => setNewMenuOpen((isOpen) => !isOpen)}
              >
                <PlusIcon />
                {t('manuscripts.new')}
                <ChevronIcon open={newMenuOpen} />
              </button>
              {newMenuOpen && (
                <div className="newManuscriptMenu" role="menu">
                  <button type="button" className="booksButton" role="menuitem" onClick={openCreateDialog}>
                    <span className="newManuscriptMenuIcon" aria-hidden="true">
                      <Icon name="file-document-light" />
                    </span>
                    <span>
                      <strong>{t('manuscripts.newOneShot')}</strong>
                      <small>{t('manuscripts.newOneShotLead')}</small>
                    </span>
                  </button>
                  <button type="button" className="booksButton" role="menuitem" onClick={openCreateBookDialog}>
                    <span className="newManuscriptMenuIcon" aria-hidden="true">
                      <Icon name="books-light" />
                    </span>
                    <span>
                      <strong>{t('manuscripts.newBook')}</strong>
                      <small>{t('manuscripts.newBookLead')}</small>
                    </span>
                  </button>
                  <button type="button" className="booksButton" role="menuitem" onClick={openCreateSeriesDialog}>
                    <span className="newManuscriptMenuIcon" aria-hidden="true">
                      <Icon name="library-light" />
                    </span>
                    <span>
                      <strong>{t('manuscripts.newSeries')}</strong>
                      <small>{t('manuscripts.newSeriesLead')}</small>
                    </span>
                  </button>
                </div>
              )}
            </div>}
          </div>

        </div>

        {canOwn && activeSection === 'all' && sources !== 'editor' && !search.trim() && (
          <ContinueWriting key={continueWritingRevision} onOpen={onContinueWriting} />
        )}

        <div className={`manuscriptList${visibleItems.length ? ' hasItems' : ''}${view === 'list' ? ' manuscriptCompactList' : ''}`}>
          {loading ? (
            <TadpoleLoadingState className="booksLoading" label={t('manuscripts.loading')} />
          ) : visibleItems.length ? (
            <>
              {view === 'list' && <ManuscriptListColumns kindLabel={t('manuscripts.viewMode.type')} />}
              {visibleItems.map((item) => (
                <LibraryCard
                  key={`${item.kind}-${item.id}`}
                  item={item}
                  view={view}
                  onOpen={onOpen}
                  onOpenSeries={onOpenSeries}
                  onEdit={setEditing}
                  onDelete={setDeleting}
                  onAddToSeries={setAddingToSeries}
                  onExport={setExporting}
                  onPutInDrawer={putInDrawer}
                  drawerBusy={puttingInDrawerId === item.id}
                  onEditorialAccess={setEditorAccess}
                  onReviewLinks={setReviewLinksFor}
                />
              ))}
            </>
          ) : items.length ? (
            <div className="booksEmptyState compact">
              <span className="booksEmptyIcon" aria-hidden="true">
                <Icon name={search.trim() ? 'sad-square-light' : filterIcon(activeSection)} />
              </span>
              <h2>
                {search.trim()
                  ? t('manuscripts.noMatches')
                  : t('manuscripts.noFilterItems', { items: filterLabel(activeSection, t) })}
              </h2>
              <p>
                {search.trim()
                  ? t('manuscripts.tryDifferentSearch')
                  : sources === 'editor'
                    ? t('editorManuscripts.noFilterLead')
                    : t('manuscripts.createFilterItem', { item: singularFilterLabel(activeSection, t) })}
              </p>
            </div>
          ) : (
            <div className="booksEmptyState">
              <span className="booksEmptyIcon" aria-hidden="true">
                <Icon name="documents-light" />
              </span>
              <h2>{t(sources === 'editor' ? 'editorManuscripts.emptyTitle' : 'manuscripts.noManuscripts')}</h2>
              <p>{t(sources === 'editor' ? 'editorManuscripts.emptyLead' : 'manuscripts.emptyLead')}</p>
              {sources !== 'editor' && <div className="emptyCreateActions">
                <button type="button" className="emptyCreateButton booksButton" onClick={openCreateDialog}>
                  <Icon name="file-document-light" />
                  {t('manuscripts.createOneShot')}
                </button>
                <button type="button" className="emptyCreateButton secondary booksButton" onClick={openCreateBookDialog}>
                  <Icon name="books-light" />
                  {t('manuscripts.createBook')}
                </button>
                <button type="button" className="emptyCreateButton secondary booksButton" onClick={openCreateSeriesDialog}>
                  <Icon name="library-light" />
                  {t('manuscripts.createSeries')}
                </button>
              </div>}
            </div>
          )}
        </div>
      </main>

      <nav className={`mobileLibraryBottomBar ${editorMode ? 'editorAvailableLibrary' : ''}`} aria-label={t('app.manuscripts')}>
        <div className="mobileLibraryBottomBarSurface">
          <MobileManuscriptCategorySelector
            filter={activeSection}
            counts={filterCounts}
            onChange={onSelectSection}
            editorMode={editorMode}
          />
          {!editorMode && <button
            type="button"
            className="mobileManuscriptDrawerButton mobileLibraryBarButton booksButton"
            title={t('manuscripts.drawer')}
            aria-label={t('manuscripts.drawer')}
            onClick={() => setDrawerOpen(true)}
          >
            <Icon name="bedside-table-3-light" />
          </button>}
          {!editorMode && <div className="newManuscript mobileNewManuscript" ref={mobileMenuRef}>
            <button
              type="button"
              className="mobileLibraryCreateButton booksButton"
              title={t('manuscripts.new')}
              aria-label={t('manuscripts.new')}
              aria-haspopup="menu"
              aria-expanded={newMenuOpen}
              onClick={() => setNewMenuOpen((isOpen) => !isOpen)}
            >
              <PlusIcon />
            </button>
            {newMenuOpen && (
              <div className="newManuscriptMenu mobileNewManuscriptMenu" role="menu">
                <button type="button" className="booksButton" role="menuitem" onClick={openCreateDialog}>
                  <span className="newManuscriptMenuIcon" aria-hidden="true"><Icon name="file-document-light" /></span>
                  <span><strong>{t('manuscripts.newOneShot')}</strong><small>{t('manuscripts.newOneShotLead')}</small></span>
                </button>
                <button type="button" className="booksButton" role="menuitem" onClick={openCreateBookDialog}>
                  <span className="newManuscriptMenuIcon" aria-hidden="true"><Icon name="books-light" /></span>
                  <span><strong>{t('manuscripts.newBook')}</strong><small>{t('manuscripts.newBookLead')}</small></span>
                </button>
                <button type="button" className="booksButton" role="menuitem" onClick={openCreateSeriesDialog}>
                  <span className="newManuscriptMenuIcon" aria-hidden="true"><Icon name="library-light" /></span>
                  <span><strong>{t('manuscripts.newSeries')}</strong><small>{t('manuscripts.newSeriesLead')}</small></span>
                </button>
              </div>
            )}
          </div>}
          <MobileLibraryQueryControls
            search={search}
            searchLabel={t('manuscripts.search')}
            searchPlaceholder={t('manuscripts.searchPlaceholder')}
            sort={sortOrder}
            sortLabel={t('manuscripts.sort')}
            sortOptions={[
              { value: 'updated', label: t('manuscripts.recentlyUpdated') },
              { value: 'created', label: t('manuscripts.recentlyCreated') },
              { value: 'title', label: t('manuscripts.titleAscending') },
            ]}
            onSearchChange={setSearch}
            onSortChange={setSortOrder}
            view={view}
            onViewChange={setView}
            renderSortFilter={canOwn && canEdit ? (focusable) => renderSourceFilter(true, focusable) : undefined}
          />
        </div>
      </nav>

      {createDialogOpen && (
        <CreateOneShotDialog
          onClose={() => setCreateDialogOpen(false)}
          onCreated={handleCreated}
          onError={onError}
          coverUploadLimitBytes={coverUploadLimitBytes}
        />
      )}
      {createBookDialogOpen && (
        <CreateBookDialog
          onClose={() => setCreateBookDialogOpen(false)}
          onCreated={(manuscript) => {
            handleCreated(manuscript)
            setCreateBookDialogOpen(false)
          }}
          onError={onError}
          coverUploadLimitBytes={coverUploadLimitBytes}
        />
      )}
      {createSeriesDialogOpen && (
        <SeriesDialog
          onClose={() => setCreateSeriesDialogOpen(false)}
          onSaved={handleSeriesSaved}
          onError={onError}
          coverUploadLimitBytes={coverUploadLimitBytes}
        />
      )}
      {editing?.kind !== 'series' && editing && (
        <EditManuscriptDialog
          manuscript={editing}
          onClose={() => setEditing(null)}
          onSaved={handleSaved}
          onError={onError}
          coverUploadLimitBytes={coverUploadLimitBytes}
        />
      )}
      {editing?.kind === 'series' && (
        <SeriesDialog
          series={editing}
          onClose={() => setEditing(null)}
          onSaved={handleSeriesSaved}
          onError={onError}
          coverUploadLimitBytes={coverUploadLimitBytes}
        />
      )}
      {deleting?.kind !== 'series' && deleting && (
        <DeleteManuscriptDialog
          manuscript={deleting}
          onClose={() => setDeleting(null)}
          onDeleted={handleDeleted}
          onError={onError}
        />
      )}
      {deleting?.kind === 'series' && (
        <DeleteSeriesDialog
          series={deleting}
          onClose={() => setDeleting(null)}
          onDeleted={handleSeriesDeleted}
          onError={onError}
        />
      )}
      {addingToSeries && (
        <AddToSeriesDialog
          book={addingToSeries}
          onClose={() => setAddingToSeries(null)}
          onAdded={handleAddedToSeries}
          onError={onError}
        />
      )}
      {exporting && (
        <ManuscriptExportDialog
          manuscript={exporting}
          onClose={() => setExporting(null)}
          onError={onError}
          onMessage={onMessage}
        />
      )}
      {drawerOpen && (
        <ManuscriptDrawerDialog
          onClose={() => setDrawerOpen(false)}
          onOpen={(id) => onOpen(id, 'owner')}
          onOpenSeries={onOpenSeries}
          onRestored={(item) => {
            setOwnedItems((current) => [
              item,
              ...current.filter((candidate) => (
                candidate.kind !== item.kind || candidate.id !== item.id
              )),
            ])
            setContinueWritingRevision((revision) => revision + 1)
          }}
          onError={onError}
          onMessage={onMessage}
        />
      )}
      {editorAccess && (
        <ManuscriptEditorAccessDialog
          manuscript={editorAccess}
          onCountChange={updateEditorCount}
          onClose={() => setEditorAccess(null)}
          onError={onError}
          onMessage={onMessage}
        />
      )}
      {reviewLinksFor && (
        <Suspense fallback={null}>
          <ReviewShareDialog
            manuscriptId={reviewLinksFor}
            onClose={() => setReviewLinksFor(null)}
            onError={onError}
            onMessage={onMessage}
          />
        </Suspense>
      )}
    </div>
  )
}

function MobileManuscriptCategorySelector({
  filter,
  counts,
  onChange,
  editorMode,
}: {
  filter: ManuscriptFilter
  counts: Record<ManuscriptFilter, number>
  onChange: (filter: ManuscriptFilter) => void
  editorMode: boolean
}) {
  const { t, i18n } = useTranslation()
  const [menuOpen, setMenuOpen] = useState(false)
  const selectorRef = useRef<HTMLDivElement>(null)
  const sections = editorMode ? editorManuscriptLibrarySections : manuscriptLibrarySections
  const active = sections.find(([value]) => value === filter) ?? sections[0]
  const numberFormatter = new Intl.NumberFormat(i18n.resolvedLanguage)

  useEffect(() => {
    if (!menuOpen) return

    function closeOnOutsidePointer(event: PointerEvent) {
      if (!selectorRef.current?.contains(event.target as Node)) setMenuOpen(false)
    }

    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') setMenuOpen(false)
    }

    document.addEventListener('pointerdown', closeOnOutsidePointer)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsidePointer)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [menuOpen])

  return (
    <div className="mobileManuscriptCategorySelector" ref={selectorRef}>
      <button
        type="button"
        className={`mobileManuscriptCategoryTrigger booksButton ${menuOpen ? 'active' : ''}`}
        title={t(active[1])}
        aria-label={t(active[1])}
        aria-haspopup="menu"
        aria-expanded={menuOpen}
        onClick={() => setMenuOpen((open) => !open)}
      >
        <Icon name={manuscriptLibrarySectionIcon(active[0])} />
        <span>{t(active[1])}</span>
        <small>{numberFormatter.format(counts[active[0]])}</small>
        <Icon name="arrow-down-2" className={menuOpen ? 'open' : ''} />
      </button>
      {menuOpen && (
        <div className="mobileManuscriptCategoryMenu" role="menu">
          {sections.map(([value, labelKey]) => (
            <button
              type="button"
              className={`booksButton ${filter === value ? 'active' : ''}`}
              role="menuitemradio"
              aria-checked={filter === value}
              key={value}
              onClick={() => {
                onChange(value)
                setMenuOpen(false)
              }}
            >
              <Icon name={manuscriptLibrarySectionIcon(value)} />
              <span>{t(labelKey)}</span>
              <small>{numberFormatter.format(counts[value])}</small>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

function LibraryCard({
  item,
  view,
  onOpen,
  onOpenSeries,
  onEdit,
  onDelete,
  onAddToSeries,
  onExport,
  onPutInDrawer,
  drawerBusy,
  onEditorialAccess,
  onReviewLinks,
}: {
  item: LibraryItem | AvailableManuscript
  view: ManuscriptView
  onOpen: (manuscriptId: string, mode: ManuscriptAccessMode) => void
  onOpenSeries: (seriesId: string) => void
  onEdit: (item: LibraryItem) => void
  onDelete: (item: LibraryItem) => void
  onAddToSeries: (book: Manuscript) => void
  onExport: (manuscript: Manuscript) => void
  onPutInDrawer: (item: LibraryItem) => Promise<void>
  drawerBusy: boolean
  onEditorialAccess: (manuscript: Manuscript) => void
  onReviewLinks: (manuscriptId: string) => void
}) {
  const { t, i18n } = useTranslation()
  const author = 'author' in item ? item.author : null
  const readOnly = author !== null

  const actions: LibraryAction[] = 'author' in item ? [] : [
    {
      key: 'edit',
      label: t('manuscripts.editDetails'),
      icon: <Icon name="edit-light" />,
      onSelect: () => onEdit(item),
    },
    ...(item.kind !== 'series' ? [{
      key: 'editorial-access',
      label: t('editorAccess.action'),
      icon: <Icon name="pen-light" />,
      trailing: <EditorialAccessBadge count={item.editorGrantCount ?? 0} />,
      onSelect: () => onEditorialAccess(item),
    }, {
      key: 'review-links',
      label: t('reviewShare.manageLinks'),
      icon: <Icon name="link-minimalistic-light" />,
      trailing: <ReviewShareBadges manuscriptId={item.id} />,
      onSelect: () => onReviewLinks(item.id),
    }, {
      key: 'export',
      label: t('manuscripts.export'),
      icon: <Icon name="archive-light" />,
      onSelect: () => onExport(item),
    }] : []),
    ...(item.kind === 'book' ? [{
      key: 'add-to-series',
      label: t('manuscripts.addToSeries'),
      icon: <Icon name="library-light" />,
      separatorBefore: true,
      onSelect: () => onAddToSeries(item),
    }] : []),
    {
      key: 'drawer',
      label: drawerBusy ? t('manuscripts.puttingInDrawer') : t('manuscripts.putInDrawer'),
      icon: <Icon name="bedside-table-3-light" />,
      disabled: drawerBusy,
      separatorBefore: item.kind !== 'book',
      onSelect: () => void onPutInDrawer(item),
    },
    {
      key: 'delete',
      label: t('manuscripts.delete'),
      icon: <Icon name="trash-bin-trash-light" />,
      danger: true,
      separatorBefore: true,
      onSelect: () => onDelete(item),
    },
  ]

  const openItem = () => item.kind === 'series' ? onOpenSeries(item.id) : onOpen(item.id, readOnly ? 'editor' : 'owner')
  const authorIndicator = author && <SharedManuscriptAuthor author={author} />

  if (view === 'list') {
    return (
      <ManuscriptListRow
        item={item}
        kind={item.kind === 'series' ? t('manuscripts.viewMode.seriesType') : kindLabel(item, t)}
        actions={actions}
        onOpen={openItem}
        accessory={authorIndicator}
      />
    )
  }

  const cardContent = (
    <>
      <div className="oneShotCover">
        {item.coverThumbnailMediumUrl ? (
          <PrivateImage src={`${API_BASE}${item.coverThumbnailMediumUrl}?v=${item.coverVersion}`} alt="" loading="lazy" decoding="async" draggable={readOnly ? undefined : false} />
        ) : (
          <Icon name={
            item.kind === 'book'
              ? 'books-light'
              : item.kind === 'series'
                ? 'library-light'
                : 'file-document-light'
          } />
        )}
      </div>
      <div className="oneShotCardBody">
        <div className="manuscriptCardBadges">
          <span className="oneShotKind">{kindLabel(item, t)}</span>
          {item.kind !== 'series' && <ManuscriptStatusChip status={item.status} />}
        </div>
        <h2>{item.title}</h2>
        <p>{item.synopsis || t('manuscripts.noSynopsis')}</p>
        {item.kind === 'series' && (
          <span className="seriesBookCount">
            {t('manuscripts.bookCount', { count: item.bookCount })}
          </span>
        )}
        <time dateTime={item.updatedAt}>
          {t('manuscripts.updated', {
            date: formatDate(item.updatedAt, i18n.resolvedLanguage),
          })}
        </time>
      </div>
    </>
  )

  return (
    <article className={item.kind === 'series' ? 'oneShotCard series' : 'oneShotCard'}>
      <ContextActionMenuButton
        menuTitle={item.title}
        actions={actions}
        className="oneShotCardOpen booksButton"
        onClick={openItem}
      >
        {cardContent}
      </ContextActionMenuButton>
      {authorIndicator}
    </article>
  )
}

function SharedManuscriptAuthor({ author }: { author: AvailableManuscript['author'] }) {
  const { t } = useTranslation()
  const tooltipId = useId()
  const buttonRef = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  const name = author.displayName.trim() || author.username

  useEffect(() => {
    if (!open) return
    function dismissOutside(event: PointerEvent) {
      if (!buttonRef.current?.contains(event.target as Node)) setOpen(false)
    }
    function dismissOnEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('pointerdown', dismissOutside)
    document.addEventListener('keydown', dismissOnEscape)
    return () => {
      document.removeEventListener('pointerdown', dismissOutside)
      document.removeEventListener('keydown', dismissOnEscape)
    }
  }, [open])

  return (
    <div
      className="manuscriptCardMenu sharedManuscriptAuthor"
      onPointerEnter={(event) => { if (event.pointerType === 'mouse') setOpen(true) }}
      onPointerLeave={(event) => {
        if (event.pointerType === 'mouse' && !buttonRef.current?.matches(':focus-visible')) setOpen(false)
      }}
    >
      <button
        type="button"
        className="manuscriptCardMenuButton booksButton"
        ref={buttonRef}
        aria-label={t('manuscripts.sourceEditor')}
        aria-describedby={tooltipId}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onClick={() => setOpen(true)}
      >
        <Icon name="mynaui-pen" />
      </button>
      <span className="sharedManuscriptAuthorTooltip" id={tooltipId} role="tooltip" hidden={!open}>
        <span className="sharedManuscriptAuthorIdentity">
          {open && <ManuscriptIdentityAvatar name={name} avatarUrl={author.avatarUrl} />}
          <span>{t('manuscripts.sharedAuthor', { name })}</span>
        </span>
      </span>
    </div>
  )
}

function kindLabel(item: LibraryItem | AvailableManuscript, t: TFunction) {
  if (item.kind === 'series') return t('manuscripts.series')
  return item.kind === 'book' ? t('manuscripts.book') : t('manuscripts.oneShot')
}

function filterLabel(filter: ManuscriptFilter, t: TFunction) {
  if (filter === 'series') return t('manuscripts.filterSeries')
  if (filter === 'book') return t('manuscripts.filterBooks')
  if (filter === 'oneshot') return t('manuscripts.filterOneShots')
  return t('manuscripts.filterManuscripts')
}

function singularFilterLabel(filter: ManuscriptFilter, t: TFunction) {
  if (filter === 'series') return t('manuscripts.singularSeries')
  if (filter === 'book') return t('manuscripts.singularBook')
  return t('manuscripts.singularOneShot')
}

function filterIcon(filter: ManuscriptFilter) {
  return manuscriptLibrarySectionIcon(filter)
}

function formatDate(value: string, locale: string | undefined) {
  return new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(new Date(value))
}

export function PlusIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
}

function ChevronIcon({ open }: { open: boolean }) {
  return <svg className={open ? 'open' : ''} viewBox="0 0 24 24" aria-hidden="true"><path d="m7 10 5 5 5-5" /></svg>
}
