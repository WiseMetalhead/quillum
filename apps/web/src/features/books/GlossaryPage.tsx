import { type FormEvent, type ReactNode, type RefObject, lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { CustomSelect } from '../shared/CustomSelect'
import { useTranslation } from 'react-i18next'
import TadpoleIcon from '~icons/svg-spinners/tadpole'
import { API_BASE, ApiError, apiDownload, apiRequest, apiUpload } from '../../api/client'
import { Icon } from '../../icons/Icon'
import type { StorageItem } from '../../types'
import { ContextualSearchFilterChip } from '../dashboard/ContextualSearchFilterChip'
import { useContextualPageSearch } from '../dashboard/useContextualWorkspaceSearch'
import { ActionDialog } from '../shared/ActionDialog'
import { PrivateImage } from '../shared/PrivateImage'
import { SectionSidebarToggle } from '../shared/SectionSidebarToggle'
import { StorageImagePickerDialog } from '../shared/StorageImagePickerDialog'
import { TadpoleLoadingState } from '../shared/TadpoleLoadingState'
import { useMobileDialogTransition } from '../shared/useMobileDialogTransition'
import { usePersistentSidebarState } from '../shared/usePersistentSidebarState'
import type { GlossaryArticleDocumentHandle } from './GlossaryArticleDocument'
import {
  GlossaryArticleExportDialog,
  type GlossaryArticleExportFormat,
} from './GlossaryArticleExportDialog'
import { GlossaryArticleImportStep } from './GlossaryArticleImportStep'
import { GlossaryArticleDetails, type GlossaryArticleTab } from './GlossaryArticleDetails'
import { GlossaryAttributeDialog, GlossaryAttributeManager } from './GlossaryAttributeManager'
import { GlossaryCategoryDialogFrame } from './GlossaryCategoryDialogFrame'
import type { GlossaryAttributeLink } from './GlossaryAttributeTypes'
import { GlossaryOverview, type GlossaryOverviewHandle } from './GlossaryOverview'
import { useGlossaryWideArticle } from './useGlossaryAttributeEnvironment'
import { GlossaryCategoryIcon, GlossaryGameIcon, glossaryGameIconIds } from './GlossaryCategoryIcon'
import { MobileLibraryActionSheet } from '../shared/MobileLibraryActionSheet'
import type {
  GlossaryArticle,
  GlossaryArticleSummary,
  GlossaryCategory,
  GlossaryLayout,
  GlossaryScope,
  GlossarySort,
  GlossaryView,
} from './GlossaryTypes'
import './GlossaryPage.css'

type Props = {
  userId: number
  apiPath: string
  draftScopeId: string
  onBackToSeries?: () => void
  initialArticleId: string | null
  onError: (error: string) => void
}

type ArticlePage = {
  items: GlossaryArticleSummary[]
  total: number
  page: number
  pageSize: number
  initials: string[]
}

const GlossaryArticleDocument = lazy(() => import('./GlossaryArticleDocument').then((module) => ({
  default: module.GlossaryArticleDocument,
})))

const ICON_PAGE_SIZE = 48
const ACCEPTED_GLOSSARY_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp'])
const MOBILE_ALPHABETS = [
  'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
  'АБВГДЕЁЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯ',
]

function groupAlphabetInitials(initials: string[]) {
  const ranges: string[][] = []
  let currentAlphabet = -1
  let rangeStart = -1
  for (const initial of initials) {
    const normalized = initial.toLocaleUpperCase()
    const alphabet = MOBILE_ALPHABETS.findIndex((candidate) => candidate.includes(normalized))
    const position = alphabet >= 0 ? MOBILE_ALPHABETS[alphabet].indexOf(normalized) : -1
    const currentRange = ranges.at(-1)
    if (!currentRange || alphabet < 0 || currentAlphabet !== alphabet || position < rangeStart || position - rangeStart > 4) {
      ranges.push([initial])
      currentAlphabet = alphabet
      rangeStart = position
    } else {
      currentRange.push(initial)
    }
  }
  return ranges
}

function PlusIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
}

type GlossaryArticleCreateDialogFrameProps = {
  title: string
  description: string
  busy: boolean
  importing: boolean
  creationChoiceOpen: boolean
  stepDirection: 'forward' | 'back' | null
  primaryLabel: string
  primaryDisabled: boolean
  initialFocusRef: RefObject<HTMLElement | null>
  onImportBack: () => void
  onContinue: () => void
  onClose: () => void
  children: (closeDialog: () => void) => ReactNode
}

function GlossaryArticleCreateDialogFrame({
  title,
  description,
  busy,
  importing,
  creationChoiceOpen,
  stepDirection,
  primaryLabel,
  primaryDisabled,
  initialFocusRef,
  onImportBack,
  onContinue,
  onClose,
  children,
}: GlossaryArticleCreateDialogFrameProps) {
  const { t } = useTranslation()
  const { backdropStateClass, close: closeDialog, closing } = useMobileDialogTransition({ onClose, initialFocusRef })
  return (
    <ActionDialog
      variant="structured"
      title={title}
      description={description}
      closeLabel={t('common.close')}
      mobileBackLabel={t('common.back')}
      mobileBackAction={importing ? onImportBack : closeDialog}
      titleClassName={stepDirection ? `glossaryCreationTitle ${stepDirection}` : undefined}
      escapeAction={() => {
        if (creationChoiceOpen) return
        if (importing && window.matchMedia('(max-width: 520px)').matches) onImportBack()
        else closeDialog()
      }}
      mobilePrimaryAction={{
        label: primaryLabel,
        icon: <Icon name={importing ? 'check-circle-1-light' : 'arrow-right-1'} />,
        disabled: closing || primaryDisabled,
        onClick: importing
          ? () => document.querySelector<HTMLFormElement>('#glossary-article-create-form')?.requestSubmit()
          : onContinue,
      }}
      busy={busy}
      className={`glossaryFormDialog glossaryArticleCreateDialog glossaryCategoryView ${importing ? 'glossaryImportDialog' : ''}`}
      backdropClassName={`glossaryCategoryBackdrop ${backdropStateClass}`}
      onClose={closeDialog}
    >
      {children(closeDialog)}
    </ActionDialog>
  )
}

type GlossaryArticleBottomSheetFrameProps = {
  title: string
  description?: string
  busy: boolean
  role?: 'dialog' | 'alertdialog'
  className?: string
  onClose: () => void
  children: (controls: { close: () => void; closing: boolean; finishAfterExit: (complete: () => void) => void }) => ReactNode
}

function GlossaryArticleBottomSheetFrame({
  title,
  description,
  busy,
  role = 'dialog',
  className = '',
  onClose,
  children,
}: GlossaryArticleBottomSheetFrameProps) {
  const { t } = useTranslation()
  const { backdropStateClass, close, closing, finishAfterExit } = useMobileDialogTransition({ onClose })
  return (
    <ActionDialog
      variant="structured"
      role={role}
      title={title}
      description={description}
      closeLabel={t('common.close')}
      busy={busy || closing}
      className={`glossaryArticleBottomSheet ${className}`.trim()}
      backdropClassName={`glossaryArticleBottomSheetBackdrop ${backdropStateClass}`}
      onClose={close}
    >
      {children({ close, closing, finishAfterExit })}
    </ActionDialog>
  )
}

function relativeTime(value: string, locale: string) {
  const seconds = Math.round((new Date(value).getTime() - Date.now()) / 1000)
  const formatter = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' })
  if (Math.abs(seconds) < 60) return formatter.format(seconds, 'second')
  const minutes = Math.round(seconds / 60)
  if (Math.abs(minutes) < 60) return formatter.format(minutes, 'minute')
  const hours = Math.round(minutes / 60)
  if (Math.abs(hours) < 24) return formatter.format(hours, 'hour')
  const days = Math.round(hours / 24)
  if (Math.abs(days) < 30) return formatter.format(days, 'day')
  const months = Math.round(days / 30)
  if (Math.abs(months) < 12) return formatter.format(months, 'month')
  return formatter.format(Math.round(months / 12), 'year')
}

function headingText(node: Record<string, unknown>) {
  const content = Array.isArray(node.content) ? node.content : []
  return content.map((child) => (
    typeof child === 'object' && child && 'text' in child ? String(child.text ?? '') : ''
  )).join('')
}

type GlossaryImagePickerProps = {
  label: string
  mode: 'thumbnail' | 'cover'
  file: File | null
  onChange: (file: File | null) => void
  media?: StorageItem | null
  onMediaChange?: (media: StorageItem | null) => void
  existingUrl?: string
  removeExisting?: boolean
  onRemoveExistingChange?: (removed: boolean) => void
  busy?: boolean
}

function GlossaryImagePicker({
  label,
  mode,
  file,
  onChange,
  media = null,
  onMediaChange,
  existingUrl = '',
  removeExisting = false,
  onRemoveExistingChange,
  busy = false,
}: GlossaryImagePickerProps) {
  const { t } = useTranslation()
  const [preview, setPreview] = useState('')
  const [error, setError] = useState('')
  const [pickerOpen, setPickerOpen] = useState(false)
  const previewUrlRef = useRef('')

  useEffect(() => () => {
    if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current)
  }, [])

  function select(fileCandidate: File | undefined) {
    setError('')
    if (!fileCandidate) return
    if (!ACCEPTED_GLOSSARY_IMAGE_TYPES.has(fileCandidate.type)) {
      setError(t('glossary.imageInvalidType'))
      return
    }
    if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current)
    previewUrlRef.current = URL.createObjectURL(fileCandidate)
    setPreview(previewUrlRef.current)
    onRemoveExistingChange?.(false)
    onMediaChange?.(null)
    onChange(fileCandidate)
  }

  function remove() {
    if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current)
    previewUrlRef.current = ''
    setPreview('')
    setError('')
    onChange(null)
    onMediaChange?.(null)
    if (existingUrl) onRemoveExistingChange?.(true)
  }

  const displayedPreview = preview || (media ? `${API_BASE}${media.previewUrl}` : '') || (!removeExisting ? existingUrl : '')
  const hasImage = Boolean(file || media || displayedPreview)

  return (
    <div className="dialogField">
      <span>{label} <em>{t('manuscripts.optional')}</em></span>
      <div className={`glossaryImagePicker ${mode} ${displayedPreview ? 'hasPreview' : ''}`} aria-busy={busy}>
        {displayedPreview ? <img src={displayedPreview} alt={t(mode === 'cover' ? 'glossary.coverPreview' : 'glossary.thumbnailPreview')} /> : (
          <span className="glossaryImagePickerIcon" aria-hidden="true">
            <Icon name={mode === 'cover' ? 'gallery-light' : 'notebook-light'} />
          </span>
        )}
        <div>
          <strong>{file ? file.name : media ? media.title : hasImage ? t(mode === 'cover' ? 'glossary.currentCover' : 'glossary.currentThumbnail') : t(mode === 'cover' ? 'glossary.uploadCover' : 'glossary.uploadThumbnail')}</strong>
          <small>{t('glossary.imageRequirements')}</small>
          <div className="glossaryImagePickerActions">
            <label className="glossaryImageFileButton">
              {t('cover.uploadFile')}
              <input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={(event) => select(event.target.files?.[0])} />
            </label>
            <button type="button" className="glossaryImageFileButton spaceButton" disabled={busy} onClick={() => setPickerOpen(true)}>{t('mediaPicker.select')}</button>
            {hasImage && <button type="button" className="glossaryImageRemoveButton booksButton" disabled={busy} onClick={remove}>{t('cover.remove')}</button>}
          </div>
        </div>
        {busy && (
          <div className="imageUploadOverlay" role="status" aria-live="polite">
            <TadpoleIcon />
            <span>{t(mode === 'cover' ? 'uploads.processingCover' : 'uploads.processingImage')}</span>
          </div>
        )}
      </div>
      {error && <small className="fieldError">{error}</small>}
      <StorageImagePickerDialog open={pickerOpen} onClose={() => setPickerOpen(false)} onSelect={(item) => {
        if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current)
        previewUrlRef.current = ''
        setPreview('')
        onChange(null)
        onMediaChange?.(item)
        onRemoveExistingChange?.(false)
        setPickerOpen(false)
      }} />
    </div>
  )
}

export function GlossaryPage({ userId, apiPath, draftScopeId, initialArticleId, onBackToSeries, onError }: Props) {
  const { t, i18n } = useTranslation()
  const [scope, setScope] = useState<GlossaryScope | null>(null)
  const [view, setView] = useState<GlossaryView>('all')
  const [layout, setLayout] = useState<GlossaryLayout>('grid')
  const [sort, setSort] = useState<GlossarySort>('az')
  const [initial, setInitial] = useState('')
  const [sidebarCollapsed, toggleSidebar, sidebarPreviewProps] = usePersistentSidebarState()
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false)
  const [mobilePanel, setMobilePanel] = useState<'alphabet' | 'search' | 'sort' | null>(null)
  const [articlePage, setArticlePage] = useState<ArticlePage>({
    items: [], total: 0, page: 1, pageSize: 48, initials: [],
  })
  const [articleOptions, setArticleOptions] = useState<GlossaryArticleSummary[]>([])
  const [loading, setLoading] = useState(true)
  const [articleListStatus, setArticleListStatus] = useState<'loading' | 'ready' | 'failed'>('loading')
  const [activeArticle, setActiveArticle] = useState<GlossaryArticle | null>(null)
  const [articleTab, setArticleTab] = useState<GlossaryArticleTab>('overview')
  const [articleEditing, setArticleEditing] = useState(false)
  const wideArticle = useGlossaryWideArticle()
  const [articleLoading, setArticleLoading] = useState(false)
  const [createArticleOpen, setCreateArticleOpen] = useState(false)
  const [articleSubmitting, setArticleSubmitting] = useState(false)
  const [articleImporting, setArticleImporting] = useState(false)
  const [articleCreationChoiceOpen, setArticleCreationChoiceOpen] = useState(false)
  const [articleStepDirection, setArticleStepDirection] = useState<'forward' | 'back' | null>(null)
  const [articleImportFile, setArticleImportFile] = useState<File | null>(null)
  const [articleTitle, setArticleTitle] = useState('')
  const [articleSynopsis, setArticleSynopsis] = useState('')
  const [articleCategoryId, setArticleCategoryId] = useState('')
  const [articleThumbnail, setArticleThumbnail] = useState<File | null>(null)
  const [articleCover, setArticleCover] = useState<File | null>(null)
  const [articleThumbnailMedia, setArticleThumbnailMedia] = useState<StorageItem | null>(null)
  const [articleCoverMedia, setArticleCoverMedia] = useState<StorageItem | null>(null)
  const [categoryDialog, setCategoryDialog] = useState<'create' | 'manage' | null>(null)
  const [editingCategory, setEditingCategory] = useState<GlossaryCategory | null>(null)
  const [managedAttributeCategory, setManagedAttributeCategory] = useState<GlossaryCategory | null>(null)
  const [attributeDefinitionsRefresh, setAttributeDefinitionsRefresh] = useState(0)
  const [categoryName, setCategoryName] = useState('')
  const [categoryDescription, setCategoryDescription] = useState('')
  const [categoryIcon, setCategoryIcon] = useState(glossaryGameIconIds[0])
  const [iconSearch, setIconSearch] = useState('')
  const [iconLimit, setIconLimit] = useState(ICON_PAGE_SIZE)
  const [categorySubmitting, setCategorySubmitting] = useState(false)
  const [deletingCategory, setDeletingCategory] = useState<GlossaryCategory | null>(null)
  const [deleteArticleOpen, setDeleteArticleOpen] = useState(false)
  const [deleteRelationCount, setDeleteRelationCount] = useState<number | null>(null)
  const [deleteRelationCountError, setDeleteRelationCountError] = useState('')
  const [deleteRelationCountRetry, setDeleteRelationCountRetry] = useState(0)
  const [exportArticleOpen, setExportArticleOpen] = useState(false)
  const [articleExporting, setArticleExporting] = useState(false)
  const [articleExportError, setArticleExportError] = useState('')
  const [categoryPickerOpen, setCategoryPickerOpen] = useState(false)
  const [metadataDialogOpen, setMetadataDialogOpen] = useState(false)
  const [metadataTitle, setMetadataTitle] = useState('')
  const [metadataSynopsis, setMetadataSynopsis] = useState('')
  const [metadataThumbnail, setMetadataThumbnail] = useState<File | null>(null)
  const [metadataCover, setMetadataCover] = useState<File | null>(null)
  const [metadataThumbnailMedia, setMetadataThumbnailMedia] = useState<StorageItem | null>(null)
  const [metadataCoverMedia, setMetadataCoverMedia] = useState<StorageItem | null>(null)
  const [metadataRemoveThumbnail, setMetadataRemoveThumbnail] = useState(false)
  const [metadataRemoveCover, setMetadataRemoveCover] = useState(false)
  const [metadataSubmitting, setMetadataSubmitting] = useState(false)
  const [categoryDraftId, setCategoryDraftId] = useState('')
  const [categoryChanging, setCategoryChanging] = useState(false)
  const [attributeMoveRevision, setAttributeMoveRevision] = useState<number | null>(null)
  const [articleReferences, setArticleReferences] = useState<GlossaryAttributeLink[]>([])
  const [articleReferenceError, setArticleReferenceError] = useState('')
  const [pendingAttributeAction, setPendingAttributeAction] = useState<(() => void | Promise<void>) | null>(null)
  const [attributeTransitionBusy, setAttributeTransitionBusy] = useState(false)
  const [articleMenuOpen, setArticleMenuOpen] = useState(false)
  const [mobileArticleTocOpen, setMobileArticleTocOpen] = useState(false)
  const [saveStatusHost, setSaveStatusHost] = useState<HTMLSpanElement | null>(null)
  const articleDocumentRef = useRef<GlossaryArticleDocumentHandle>(null)
  const overviewRef = useRef<GlossaryOverviewHandle>(null)
  const articleTitleInputRef = useRef<HTMLInputElement>(null)
  const metadataTitleInputRef = useRef<HTMLInputElement>(null)
  const articleCreateFormRef = useRef<HTMLFormElement>(null)
  const createArticleWithoutImportRef = useRef(false)
  const createdArticleRef = useRef<GlossaryArticle | null>(null)
  const categoryNameInputRef = useRef<HTMLInputElement>(null)
  const articleMenuRef = useRef<HTMLDivElement>(null)
  const mainScrollRef = useRef<HTMLElement>(null)
  const mobileBottomBarRef = useRef<HTMLElement>(null)
  const mobileSearchInputRef = useRef<HTMLInputElement>(null)
  const routeArticleRef = useRef<string | null>(null)
  const viewStateRef = useRef({ view, search: '', sort, initial, page: 1, scrollY: 0 })

  const categoryById = useMemo(
    () => new Map(scope?.categories.map((category) => [category.id, category]) ?? []),
    [scope],
  )
  const filteredCategoryIcons = useMemo(() => {
    const query = iconSearch.trim().toLowerCase()
    return glossaryGameIconIds.filter((id) => id.includes(query))
  }, [iconSearch])

  const categoryLabel = useCallback((category: GlossaryCategory) => (
    category.systemKey
      ? t(`glossary.systemCategories.${category.systemKey}.name`)
      : category.name
  ), [t])

  const categoryDescriptionFor = useCallback((category: GlossaryCategory) => (
    category.systemKey
      ? t(`glossary.systemCategories.${category.systemKey}.description`)
      : category.description
  ), [t])

  const selectedCategory = view.startsWith('category:')
    ? categoryById.get(view.slice('category:'.length)) ?? null
    : null
  const title = selectedCategory
    ? categoryLabel(selectedCategory)
    : t(view === 'favourites'
      ? 'glossary.favourites'
      : view === 'recent'
        ? 'glossary.recentlyEdited'
        : 'glossary.mainPage')
  const description = selectedCategory
    ? categoryDescriptionFor(selectedCategory)
    : t(view === 'favourites'
      ? 'glossary.favouritesDescription'
      : view === 'recent'
        ? 'glossary.recentDescription'
        : 'glossary.mainDescription')
  const clearInitialForContextSearch = useCallback(() => setInitial(''), [])
  const {
    query: search,
    setQuery: setSearch,
    publishResults: publishContextualSearchResults,
  } = useContextualPageSearch({
    key: `glossary:${draftScopeId}`,
    label: t('glossary.contextSearchLabel', { scope: title }),
    placeholder: t('glossary.contextSearchPlaceholder'),
    emptyMessage: t('glossary.contextNoMatches'),
    onQueryChange: clearInitialForContextSearch,
  })

  const fetchScope = useCallback((signal?: AbortSignal) => (
    apiRequest<{ glossary: GlossaryScope }>(`${apiPath}/`, { signal })
  ), [apiPath])

  const fetchArticles = useCallback((page: number, signal?: AbortSignal) => {
    const params = new URLSearchParams({
      view: view.startsWith('category:') ? 'all' : view,
      sort,
      page: String(page),
      pageSize: '48',
    })
    if (view.startsWith('category:')) params.set('categoryId', view.slice('category:'.length))
    if (search.trim()) params.set('search', search.trim())
    if (initial) params.set('initial', initial)
    return apiRequest<ArticlePage>(`${apiPath}/articles/?${params}`, { signal })
  }, [initial, apiPath, search, sort, view])

  const fetchArticleOptions = useCallback(async (signal?: AbortSignal) => {
    const first = await apiRequest<ArticlePage>(
      `${apiPath}/articles/?pageSize=100&sort=az`, { signal },
    )
    const remaining = await Promise.all(Array.from({ length: Math.max(0, Math.ceil(first.total / first.pageSize) - 1) }, (_, index) => (
      apiRequest<ArticlePage>(
        `${apiPath}/articles/?pageSize=100&sort=az&page=${index + 2}`, { signal },
      )
    )))
    return [first, ...remaining].flatMap((payload) => payload.items)
  }, [apiPath])

  async function loadScope() {
    const payload = await fetchScope()
    setScope(payload.glossary)
    return payload.glossary
  }

  async function loadArticles(page = 1) {
    setArticlePage(await fetchArticles(page))
  }

  async function loadArticleOptions() {
    setArticleOptions(await fetchArticleOptions())
  }

  useEffect(() => {
    const controller = new AbortController()
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(15_000)])
    void fetchScope(signal).then(({ glossary }) => {
      if (!controller.signal.aborted) setScope(glossary)
    }).catch((error: unknown) => {
      if (!controller.signal.aborted) {
        onError(error instanceof Error ? error.message : i18n.t('glossary.loadFailed'))
      }
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false)
    })
    return () => controller.abort()
  }, [i18n, fetchScope, onError])

  const needsArticleOptions = activeArticle !== null
  useEffect(() => {
    if (!needsArticleOptions) return
    const controller = new AbortController()
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(15_000)])
    void fetchArticleOptions(signal).then((options) => {
      if (!controller.signal.aborted) setArticleOptions(options)
    }).catch((error: unknown) => {
      if (!controller.signal.aborted) {
        onError(error instanceof Error ? error.message : i18n.t('glossary.loadFailed'))
      }
    })
    return () => controller.abort()
  }, [i18n, fetchArticleOptions, needsArticleOptions, onError])

  useEffect(() => {
    const controller = new AbortController()
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(15_000)])
    void fetchArticles(1, signal).then((page) => {
      if (!controller.signal.aborted) {
        setArticlePage(page)
        setArticleListStatus('ready')
      }
    }).catch((error: unknown) => {
      if (!controller.signal.aborted) {
        setArticleListStatus('failed')
        onError(error instanceof Error ? error.message : i18n.t('glossary.loadFailed'))
      }
    })
    return () => controller.abort()
  }, [i18n, fetchArticles, onError])

  useEffect(() => {
    if (!articleMenuOpen) return
    if (window.matchMedia('(max-width: 520px)').matches) return
    function closeArticleMenu(event: MouseEvent) {
      if (!articleMenuRef.current?.contains(event.target as Node)) setArticleMenuOpen(false)
    }
    function closeArticleMenuOnEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') setArticleMenuOpen(false)
    }
    document.addEventListener('mousedown', closeArticleMenu)
    document.addEventListener('keydown', closeArticleMenuOnEscape)
    return () => {
      document.removeEventListener('mousedown', closeArticleMenu)
      document.removeEventListener('keydown', closeArticleMenuOnEscape)
    }
  }, [articleMenuOpen])

  useEffect(() => {
    if (!mobileSidebarOpen && !mobilePanel) return
    function closeMobileControlsOnEscape(event: KeyboardEvent) {
      if (event.key !== 'Escape') return
      setMobileSidebarOpen(false)
      setMobilePanel(null)
    }
    document.addEventListener('keydown', closeMobileControlsOnEscape)
    return () => document.removeEventListener('keydown', closeMobileControlsOnEscape)
  }, [mobilePanel, mobileSidebarOpen])

  useEffect(() => {
    if (!mobilePanel) return
    if (mobilePanel === 'search') mobileSearchInputRef.current?.focus()
    function closeMobilePanel(event: MouseEvent) {
      if (mobileBottomBarRef.current?.contains(event.target as Node)) return
      setMobilePanel(null)
    }
    document.addEventListener('mousedown', closeMobilePanel)
    return () => document.removeEventListener('mousedown', closeMobilePanel)
  }, [mobilePanel])

  function toggleMobilePanel(panel: 'alphabet' | 'search' | 'sort') {
    setMobilePanel((current) => current === panel ? null : panel)
    setMobileSidebarOpen(false)
  }

  const requestArticleAction = useCallback((action: () => void | Promise<void>) => {
    if (overviewRef.current?.isBusy()) return
    if (overviewRef.current?.hasDraft()) {
      setPendingAttributeAction(() => action)
    } else {
      void action()
    }
  }, [])

  async function continueArticleAction(save: boolean) {
    if (!pendingAttributeAction || attributeTransitionBusy) return
    setAttributeTransitionBusy(true)
    try {
      if (save && !await overviewRef.current?.save()) {
        setPendingAttributeAction(null)
        onError(t('glossary.attributes.checkDraft'))
        return
      }
      if (!save) overviewRef.current?.discard()
      setPendingAttributeAction(null)
      await pendingAttributeAction()
    } finally {
      setAttributeTransitionBusy(false)
    }
  }

  const openArticle = useCallback((articleId: string, initialTab: GlossaryArticleTab = 'overview') => requestArticleAction(async () => {
    if (!articleId || await articleDocumentRef.current?.flush() === false) return
    setArticleMenuOpen(false)
    setMobileArticleTocOpen(false)
    setArticleLoading(true)
    try {
      const payload = await apiRequest<{ article: GlossaryArticle }>(
        `${apiPath}/articles/${articleId}/`,
      )
      setActiveArticle(payload.article)
      setArticleTab(initialTab)
      setArticleEditing(false)
    } catch (error) {
      onError(error instanceof Error ? error.message : t('glossary.openFailed'))
    } finally {
      setArticleLoading(false)
    }
  }), [apiPath, onError, requestArticleAction, t])

  useEffect(() => {
    if (!initialArticleId || routeArticleRef.current === initialArticleId) return
    routeArticleRef.current = initialArticleId
    void openArticle(initialArticleId)
  }, [initialArticleId, openArticle])

  const openArticleFromList = useCallback((articleId: string) => {
    viewStateRef.current = {
      view,
      search,
      sort,
      initial,
      page: articlePage.page,
      scrollY: mainScrollRef.current?.scrollTop ?? 0,
    }
    void openArticle(articleId)
  }, [articlePage.page, initial, openArticle, search, sort, view])

  const contextualSearchResults = useMemo(() => articlePage.items.slice(0, 5).map((article) => ({
    key: `article:${article.id}`,
    globalKey: `glossaryArticle:${article.id}`,
    title: article.title,
    meta: `${t('dashboard.searchKinds.glossaryArticle')} · ${title}`,
    icon: 'notebook-light' as const,
    onSelect: () => openArticleFromList(article.id),
  })), [articlePage.items, openArticleFromList, t, title])

  useEffect(() => {
    publishContextualSearchResults(contextualSearchResults, articlePage.total)
  }, [articlePage.total, contextualSearchResults, publishContextualSearchResults])

  function articleChanged(article: GlossaryArticle) {
    // Article autosaves and alias edits use separate requests.
    setActiveArticle((current) => current?.id === article.id ? { ...article, aliases: current.aliases } : current)
    setArticlePage((current) => ({
      ...current,
      items: current.items.map((item) => item.id === article.id ? article : item),
    }))
    setArticleOptions((current) => (
      current.map((item) => item.id === article.id ? article : item)
    ))
  }

  function applyArticleMetadataUpdate(article: GlossaryArticle) {
    setActiveArticle((current) => {
      if (current?.id !== article.id) return current
      const updated = { ...article, aliases: current.aliases }
      return articleEditing
        ? { ...updated, title: current.title, synopsis: current.synopsis, content: current.content }
        : updated
    })
  }

  function closeArticle() {
    requestArticleAction(async () => {
      if (await articleDocumentRef.current?.flush() === false) return
      finishCloseArticle()
    })
  }

  function finishCloseArticle(nextView?: GlossaryView) {
    setArticleMenuOpen(false)
    setMobileArticleTocOpen(false)
    setActiveArticle(null)
    setArticleEditing(false)
    if (nextView) {
      applyViewSelection(nextView)
      return
    }
    const previous = viewStateRef.current
    const categoryUnavailable = previous.view.startsWith('category:')
      && !scope?.categories.some((category) => previous.view === 'category:' + category.id && !category.hidden)
    setView(categoryUnavailable ? 'all' : previous.view)
    setSearch(previous.search)
    setSort(previous.sort)
    setInitial(categoryUnavailable ? '' : previous.initial)
    window.setTimeout(() => {
      if (mainScrollRef.current) mainScrollRef.current.scrollTop = categoryUnavailable ? 0 : previous.scrollY
    }, 0)
  }

  function selectView(nextView: GlossaryView) {
    if (!activeArticle) {
      applyViewSelection(nextView)
      return
    }
    requestArticleAction(async () => {
      if (await articleDocumentRef.current?.flush() === false) return
      finishCloseArticle(nextView)
    })
  }

  function applyViewSelection(nextView: GlossaryView) {
    setView(nextView)
    setInitial('')
    setMobileSidebarOpen(false)
    setMobilePanel(null)
    if (nextView === 'recent') setSort('updated-desc')
  }

  function toggleArticleMode() {
    if (!articleEditing) {
      setArticleEditing(true)
      return
    }
    requestArticleAction(async () => {
      const saved = await articleDocumentRef.current?.flush()
      if (saved !== false) setArticleEditing(false)
    })
  }

  function startArticleCreation() {
    const categoryId = selectedCategory?.id
      ?? scope?.categories.find((category) => !category.hidden)?.id
      ?? ''
    setArticleTitle('')
    setArticleSynopsis('')
    setArticleCategoryId(categoryId)
    setArticleThumbnail(null)
    setArticleCover(null)
    setArticleThumbnailMedia(null)
    setArticleCoverMedia(null)
    setArticleImporting(false)
    setArticleCreationChoiceOpen(false)
    setArticleStepDirection(null)
    setArticleImportFile(null)
    createdArticleRef.current = null
    setCreateArticleOpen(true)
  }

  function resetArticleCreationScroll() {
    if (!window.matchMedia('(max-width: 520px)').matches) return
    window.requestAnimationFrame(() => {
      articleCreateFormRef.current?.closest<HTMLElement>('.standardDialogContent')?.scrollTo({ top: 0 })
    })
  }

  function showArticleImportStep() {
    setArticleStepDirection('forward')
    setArticleImporting(true)
    resetArticleCreationScroll()
  }

  function showArticleDetailsStep() {
    setArticleStepDirection('back')
    setArticleImporting(false)
    resetArticleCreationScroll()
  }

  async function createArticle(event: FormEvent, closeDialog: () => void) {
    event.preventDefault()
    if (
      !articleTitle.trim()
      || !articleCategoryId
      || articleSubmitting
      || (articleImporting && !articleImportFile)
    ) {
      createArticleWithoutImportRef.current = false
      return
    }
    if (!articleImporting && window.matchMedia('(max-width: 520px)').matches && !createArticleWithoutImportRef.current) {
      setArticleCreationChoiceOpen(true)
      return
    }
    createArticleWithoutImportRef.current = false
    setArticleSubmitting(true)
    const form = new FormData()
    form.append('title', articleTitle.trim())
    form.append('synopsis', articleSynopsis.trim())
    form.append('categoryId', articleCategoryId)
    if (articleThumbnail) form.append('thumbnail', articleThumbnail)
    if (articleCover) form.append('cover', articleCover)
    if (articleThumbnailMedia) form.append('thumbnailMediaId', articleThumbnailMedia.id.replace(/^media:/, ''))
    if (articleCoverMedia) form.append('coverMediaId', articleCoverMedia.id.replace(/^media:/, ''))
    if (articleImporting && articleImportFile) form.append('importFile', articleImportFile)
    try {
      const payload = await apiUpload<{ article: GlossaryArticle }>(
        `${apiPath}/articles/`,
        form,
      )
      await Promise.all([loadScope(), loadArticles(), loadArticleOptions()])
      createdArticleRef.current = payload.article
      closeDialog()
    } catch (error) {
      onError(error instanceof Error ? error.message : t('glossary.createFailed'))
    } finally {
      setArticleSubmitting(false)
    }
  }

  function openCreateCategory() {
    setEditingCategory(null)
    setCategoryName('')
    setCategoryDescription('')
    setCategoryIcon(glossaryGameIconIds[0])
    setIconSearch('')
    setIconLimit(ICON_PAGE_SIZE)
    setCategoryDialog('create')
  }

  function openEditCategory(category: GlossaryCategory) {
    setEditingCategory(category)
    setCategoryName(category.name)
    setCategoryDescription(category.description)
    setCategoryIcon(category.icon)
    setIconSearch('')
    const iconIndex = glossaryGameIconIds.indexOf(category.icon)
    setIconLimit(Math.max(ICON_PAGE_SIZE, Math.ceil((iconIndex + 1) / ICON_PAGE_SIZE) * ICON_PAGE_SIZE))
    setCategoryDialog('manage')
  }

  async function saveCategory(event: FormEvent, closeDialog: () => void) {
    event.preventDefault()
    if (!categoryName.trim() || categorySubmitting) return
    setCategorySubmitting(true)
    try {
      const path = editingCategory
        ? `${apiPath}/categories/${editingCategory.id}/`
        : `${apiPath}/categories/`
      await apiRequest(path, {
        method: editingCategory ? 'PATCH' : 'POST',
        body: JSON.stringify({
          name: categoryName.trim(),
          description: categoryDescription.trim(),
          icon: categoryIcon,
        }),
      })
      await loadScope()
      closeDialog()
    } catch (error) {
      onError(error instanceof Error ? error.message : t('glossary.categorySaveFailed'))
    } finally {
      setCategorySubmitting(false)
    }
  }

  async function toggleSystemCategory(category: GlossaryCategory) {
    try {
      await apiRequest(
        `${apiPath}/categories/${category.id}/`,
        { method: 'PATCH', body: JSON.stringify({ hidden: !category.hidden }) },
      )
      await loadScope()
      if (!category.hidden && view === `category:${category.id}`) setView('all')
    } catch (error) {
      onError(error instanceof Error ? error.message : t('glossary.categorySaveFailed'))
    }
  }

  async function deleteCategory(category: GlossaryCategory) {
    if (categorySubmitting) return
    setCategorySubmitting(true)
    try {
      await apiRequest(
        `${apiPath}/categories/${category.id}/`,
        { method: 'DELETE' },
      )
      await loadScope()
      if (view === `category:${category.id}`) setView('all')
      setCategoryDialog(null)
      setEditingCategory(null)
      setDeletingCategory(null)
    } catch (error) {
      onError(error instanceof Error ? error.message : t('glossary.categoryDeleteFailed'))
    } finally {
      setCategorySubmitting(false)
    }
  }

  async function toggleFavourite(article: GlossaryArticleSummary) {
    try {
      const payload = await apiRequest<{ article: GlossaryArticle }>(
        `${apiPath}/articles/${article.id}/`,
        { method: 'PATCH', body: JSON.stringify({ favourite: !article.favourite }) },
      )
      if (activeArticle?.id === article.id) applyArticleMetadataUpdate(payload.article)
      await loadArticles(articlePage.page)
    } catch (error) {
      onError(error instanceof Error ? error.message : t('glossary.updateFailed'))
    }
  }

  function clearArticleReferenceError() {
    setArticleReferences([])
    setArticleReferenceError('')
  }

  function openCategoryPicker(categoryId: string) {
    setArticleMenuOpen(false)
    requestArticleAction(() => {
      setCategoryDraftId(categoryId)
      setAttributeMoveRevision(null)
      clearArticleReferenceError()
      setCategoryPickerOpen(true)
    })
  }

  const deleteArticleId = deleteArticleOpen ? activeArticle?.id : null
  useEffect(() => {
    if (!deleteArticleId) return
    const controller = new AbortController()
    void apiRequest<{ count: number }>(
      `${apiPath}/articles/${deleteArticleId}/relations/?countOnly=1`,
      { signal: controller.signal },
    ).then(
      ({ count }) => { if (!controller.signal.aborted) setDeleteRelationCount(count) },
      (error: unknown) => {
        if (!controller.signal.aborted) setDeleteRelationCountError(
          error instanceof ApiError
            ? t('errors.' + error.code, { defaultValue: error.code })
            : t('glossary.relations.loadError'),
        )
      },
    )
    return () => controller.abort()
  }, [deleteArticleId, deleteRelationCountRetry, apiPath, t])

  function openArticleDelete() {
    setArticleMenuOpen(false)
    requestArticleAction(() => {
      clearArticleReferenceError()
      setDeleteRelationCount(null)
      setDeleteRelationCountError('')
      setDeleteArticleOpen(true)
    })
  }

  function openArticleExport() {
    setArticleMenuOpen(false)
    requestArticleAction(() => {
      setArticleExportError('')
      setExportArticleOpen(true)
    })
  }

  function showArticleReferences(error: unknown) {
    if (!(error instanceof ApiError) || ![
      'glossary_article_referenced', 'glossary_attribute_race_referenced',
      'glossary_attribute_category_referenced',
    ].includes(error.code)) return false
    setArticleReferenceError(t(`errors.${error.code}`))
    setArticleReferences(error.details.references ?? [])
    return true
  }

  function renderArticleReferences() {
    if (!articleReferenceError) return null
    return (
      <div className="glossaryAttributeReferenceError" role="alert">
        <p>{articleReferenceError}</p>
        {articleReferences.length > 0 && <ul>{articleReferences.map((article) => (
          <li key={article.id}>{article.title}</li>
        ))}</ul>}
      </div>
    )
  }

  async function changeArticleCategory(categoryId: string) {
    if (!activeArticle) return false
    try {
      const payload = await apiRequest<{ article: GlossaryArticle }>(
        `${apiPath}/articles/${activeArticle.id}/`,
        { method: 'PATCH', body: JSON.stringify({
          categoryId,
          ...(attributeMoveRevision === null ? {} : { confirmAttributesRevision: attributeMoveRevision }),
        }) },
      )
      applyArticleMetadataUpdate(payload.article)
      await Promise.all([loadScope(), loadArticles(articlePage.page), loadArticleOptions()])
      return true
    } catch (error) {
      if (error instanceof ApiError && error.code === 'glossary_attribute_move_confirmation') {
        setAttributeMoveRevision(error.details.attributesRevision ?? null)
      } else if (!showArticleReferences(error)) {
        onError(error instanceof Error ? error.message : t('glossary.updateFailed'))
      }
      return false
    }
  }

  async function submitArticleCategory(event: FormEvent, closeDialog: () => void) {
    event.preventDefault()
    if (!categoryDraftId || categoryChanging) return
    clearArticleReferenceError()
    setCategoryChanging(true)
    const changed = await changeArticleCategory(categoryDraftId)
    if (changed) closeDialog()
    setCategoryChanging(false)
  }

  async function deleteArticle(afterDelete: () => void) {
    if (!activeArticle || deleteRelationCount === null || articleSubmitting) return
    clearArticleReferenceError()
    setArticleSubmitting(true)
    try {
      await apiRequest(
        `${apiPath}/articles/${activeArticle.id}/?confirmRelationCount=${deleteRelationCount}`,
        { method: 'DELETE' },
      )
      await Promise.all([loadScope(), loadArticles(), loadArticleOptions()])
      afterDelete()
    } catch (error) {
      if (error instanceof ApiError && error.code === 'glossary_relation_count_changed') {
        setDeleteRelationCount(error.details.relationCount ?? null)
        setDeleteRelationCountError(t('errors.glossary_relation_count_changed'))
      } else if (!showArticleReferences(error)) {
        onError(error instanceof Error ? error.message : t('glossary.deleteFailed'))
      }
    } finally {
      setArticleSubmitting(false)
    }
  }

  async function exportArticle(format: GlossaryArticleExportFormat) {
    if (!activeArticle || articleExporting) return false
    setArticleExporting(true)
    setArticleExportError('')
    try {
      const saved = await articleDocumentRef.current?.flush()
      if (saved === false) {
        setArticleExportError(t('glossary.exportSaveRequired'))
        return false
      }
      const download = await apiDownload(
        `${apiPath}/articles/${activeArticle.id}/export/`,
        { format },
      )
      const url = URL.createObjectURL(download.blob)
      const link = document.createElement('a')
      link.href = url
      link.download = download.fileName
      document.body.appendChild(link)
      link.click()
      link.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 0)
      return true
    } catch (error) {
      setArticleExportError(
        error instanceof ApiError
          ? t(`errors.${error.code}`, { defaultValue: t('glossary.exportFailed') })
          : t('glossary.exportFailed'),
      )
      return false
    } finally {
      setArticleExporting(false)
    }
  }

  function openMetadataDialog() {
    if (!activeArticle) return
    setArticleMenuOpen(false)
    setMetadataTitle(activeArticle.title)
    setMetadataSynopsis(activeArticle.synopsis)
    setMetadataThumbnail(null)
    setMetadataCover(null)
    setMetadataThumbnailMedia(null)
    setMetadataCoverMedia(null)
    setMetadataRemoveThumbnail(false)
    setMetadataRemoveCover(false)
    setMetadataDialogOpen(true)
  }

  async function saveArticleMetadata(event: FormEvent, closeDialog: () => void) {
    event.preventDefault()
    if (!activeArticle || !metadataTitle.trim() || metadataSubmitting) return
    setMetadataSubmitting(true)
    try {
      let currentArticle = activeArticle
      if (
        metadataTitle.trim() !== activeArticle.title
        || metadataSynopsis.trim() !== activeArticle.synopsis
      ) {
        const payload = await apiRequest<{ article: GlossaryArticle }>(
          `${apiPath}/articles/${activeArticle.id}/`,
          {
            method: 'PATCH',
            body: JSON.stringify({
              title: metadataTitle.trim(),
              synopsis: metadataSynopsis.trim(),
            }),
          },
        )
        currentArticle = payload.article
        articleDocumentRef.current?.updateMetadata(currentArticle.title, currentArticle.synopsis)
      }
      if (metadataRemoveThumbnail && !metadataThumbnail && !metadataThumbnailMedia) {
        const payload = await apiRequest<{ article: GlossaryArticle }>(
          `${apiPath}/articles/${activeArticle.id}/thumbnail/`,
          { method: 'DELETE' },
        )
        currentArticle = payload.article
      }
      if (metadataThumbnail || metadataThumbnailMedia) {
        const form = new FormData()
        if (metadataThumbnail) form.append('thumbnail', metadataThumbnail)
        if (metadataThumbnailMedia) form.append('mediaId', metadataThumbnailMedia.id.replace(/^media:/, ''))
        const payload = await apiUpload<{ article: GlossaryArticle }>(
          `${apiPath}/articles/${activeArticle.id}/thumbnail/`,
          form,
        )
        currentArticle = payload.article
      }
      if (metadataRemoveCover && !metadataCover && !metadataCoverMedia) {
        const payload = await apiRequest<{ article: GlossaryArticle }>(
          `${apiPath}/articles/${activeArticle.id}/cover/`,
          { method: 'DELETE' },
        )
        currentArticle = payload.article
      }
      if (metadataCover || metadataCoverMedia) {
        const form = new FormData()
        if (metadataCover) form.append('cover', metadataCover)
        if (metadataCoverMedia) form.append('mediaId', metadataCoverMedia.id.replace(/^media:/, ''))
        const payload = await apiUpload<{ article: GlossaryArticle }>(
          `${apiPath}/articles/${activeArticle.id}/cover/`,
          form,
        )
        currentArticle = payload.article
      }
      articleChanged(currentArticle)
      closeDialog()
      await loadArticles(articlePage.page)
    } catch (error) {
      onError(error instanceof Error ? error.message : t('glossary.updateFailed'))
    } finally {
      setMetadataSubmitting(false)
    }
  }

  const mobileAlphabetRanges = groupAlphabetInitials(articlePage.initials)

  const backToSeries = onBackToSeries && (
    <button type="button" className="glossaryBack spaceButton" title={t('glossary.backToSeries')}
      aria-label={t('glossary.backToSeries')} onClick={onBackToSeries}>
      <Icon name="arrow-left-1" />
    </button>
  )

  if (!scope || articleLoading) return (
    <section className="glossaryPageLoadState">
      {backToSeries && <header>{backToSeries}</header>}
      {loading || articleLoading ? (
        <TadpoleLoadingState
          className="glossaryDocumentState"
          label={t(articleLoading ? 'glossary.loadingArticle' : 'glossary.loading')}
        />
      ) : <p role="status">{t('glossary.loadFailed')}</p>}
    </section>
  )

  function renderArticle(activeArticle: GlossaryArticle, scope: GlossaryScope) {
    const currentCategory = scope.categories.find((category) => category.id === activeArticle.categoryId)
    const pinOverview = articleEditing && wideArticle
    const overview = (
      <GlossaryArticleDetails key={activeArticle.id} article={activeArticle} apiPath={apiPath}
        editing={articleEditing}
        categories={scope.categories.map((category) => ({ ...category, label: categoryLabel(category) }))}
        articleOptions={articleOptions}
        onOpenRelatedArticle={(id) => void openArticle(id, 'relations')}
        tab={articleTab} onTabChange={setArticleTab}
        onAliasesChange={(aliases) => setActiveArticle((current) => (
          current?.id === activeArticle.id ? { ...current, aliases } : current
        ))}
        onError={onError}>
        <GlossaryOverview
          ref={overviewRef}
          key={activeArticle.categoryId}
          apiPath={apiPath}
          articleId={activeArticle.id}
          categoryId={activeArticle.categoryId}
          categoryName={currentCategory ? categoryLabel(currentCategory) : undefined}
          categories={scope.categories}
          articleOptions={articleOptions}
          editing={articleEditing}
          definitionsRefresh={attributeDefinitionsRefresh}
          coverUrl={activeArticle.coverUrl}
          synopsis={activeArticle.synopsis}
          onOpenArticle={openArticle}
        />
      </GlossaryArticleDetails>
    )
    const headings = (activeArticle.content.content ?? [])
      .filter((node) => node.type === 'heading')
      .map((node, index) => ({
        id: `glossary-heading-${index}`,
        level: Number(node.attrs?.level ?? 1),
        text: headingText(node as Record<string, unknown>),
      }))
    function scrollToArticleHeading(headingIndex: number, desktop = false) {
      const selector = desktop
        ? '.glossaryArticlePage .glossaryTiptap > :is(h1, h2, h3, h4, h5)'
        : '.glossaryDocument .glossaryTiptap :is(h1, h2, h3, h4, h5)'
      const reducedMotion = desktop && window.matchMedia('(prefers-reduced-motion: reduce)').matches
      document.querySelectorAll(selector)[headingIndex]?.scrollIntoView({
        behavior: reducedMotion ? 'instant' : 'smooth',
        block: 'start',
      })
    }
    return (
      <section className="glossaryArticlePage">
        <header className="glossaryArticleMobileHeader">
          <button type="button" className="spaceButton" title={t('glossary.backToList')} aria-label={t('glossary.backToList')} onClick={closeArticle}><Icon name="arrow-left-1" /></button>
          <h1>{activeArticle.title}</h1>
          <button type="button" className={`spaceButton ${articleMenuOpen ? 'active' : ''}`} title={t('glossary.articleActions')} aria-label={t('glossary.articleActions')} aria-haspopup="dialog" aria-expanded={articleMenuOpen} onClick={() => setArticleMenuOpen(true)}><Icon name="menu-dots-light" /></button>
        </header>
        <div className="glossaryArticleColumns">
          <main className={`glossaryArticleMain${pinOverview ? ' withPinnedOverview' : ''}`}>
            <header className="glossaryArticleIntro">
              <button type="button" className="glossaryBack spaceButton"
                title={t('glossary.backToList')} aria-label={t('glossary.backToList')} onClick={closeArticle}>
                <Icon name="arrow-left-1" />
              </button>
              {activeArticle.thumbnailUrl ? (
                <PrivateImage src={`${API_BASE}${activeArticle.thumbnailUrl}`} alt="" decoding="async" />
              ) : <div className="glossaryThumbnailPlaceholder"><Icon name="notebook-light" /></div>}
              <div className="glossaryArticleIdentity">
                <div className="glossaryArticleTitleRow">
                  <h1>{activeArticle.title}</h1>
                  {articleEditing && (
                    <>
                      <span className="glossaryTitleDivider" aria-hidden="true" />
                      <span className="glossaryHeaderSaveStatus" ref={setSaveStatusHost} />
                    </>
                  )}
                </div>
              </div>
              <div className="glossaryArticleActions">
                <button type="button" title={t('glossary.favourite')} aria-label={t('glossary.favourite')} className={`spaceButton ${activeArticle.favourite ? 'active' : ''}`} onClick={() => void toggleFavourite(activeArticle)}><Icon name="star-light" /></button>
                <button type="button" className="spaceButton" title={t(articleEditing ? 'glossary.view' : 'glossary.edit')} aria-label={t(articleEditing ? 'glossary.view' : 'glossary.edit')} onClick={() => void toggleArticleMode()}><Icon name={articleEditing ? 'eye-light' : 'edit-light'} /></button>
                <div className="glossaryArticleActionMenu" ref={articleMenuRef}>
                  <button type="button" className="spaceButton" title={t('glossary.articleActions')} aria-label={t('glossary.articleActions')} aria-haspopup="menu" aria-expanded={articleMenuOpen} onClick={() => setArticleMenuOpen((open) => !open)}><Icon name="menu-dots-light" /></button>
                  {articleMenuOpen && (
                    <div className="glossaryArticleActionPopover" role="menu">
                      <button type="button" className="spaceButton" role="menuitem" onClick={openMetadataDialog}><Icon name="edit-light" />{t('glossary.editArticleData')}</button>
                      <button type="button" className="spaceButton" role="menuitem" disabled={!navigator.onLine} onClick={() => openCategoryPicker(activeArticle.categoryId)}><Icon name="notebook-bookmark-light" />{t('glossary.changeCategory')}</button>
                      <button type="button" className="spaceButton" role="menuitem" disabled={!navigator.onLine} onClick={openArticleExport}><Icon name="download-minimalistic-light" />{t('glossary.exportAction')}</button>
                      <button type="button" className="danger spaceButton" role="menuitem" onClick={openArticleDelete}><Icon name="trash-bin-trash-light" />{t('common.delete')}</button>
                    </div>
                  )}
                </div>
              </div>
            </header>
            {pinOverview && <div className="glossaryArticlePinnedOverview">{overview}</div>}
            <Suspense fallback={<TadpoleLoadingState className="glossaryDocumentState" label={t('glossary.loadingArticle')} />}>
              <GlossaryArticleDocument
                ref={articleDocumentRef}
                key={activeArticle.id}
                userId={userId}
                apiPath={apiPath}
                draftScopeId={draftScopeId}
                article={activeArticle}
                articleOptions={articleOptions}
                editable={articleEditing}
                onChange={articleChanged}
                onOpenArticle={(id) => void openArticle(id)}
                headings={headings}
                onSelectHeading={(index) => scrollToArticleHeading(index, true)}
                onOpenTableOfContents={() => setMobileArticleTocOpen(true)}
                onToggleMode={() => void toggleArticleMode()}
                onError={onError}
                saveStatusHost={saveStatusHost}
                overview={pinOverview ? undefined : overview}
              />
            </Suspense>
          </main>
        </div>
        <MobileLibraryActionSheet
          open={mobileArticleTocOpen}
          title={t('glossary.tableOfContents')}
          dismissOnSelect
          onClose={() => setMobileArticleTocOpen(false)}
          topContent={headings.length === 0 ? <p className="glossaryMobileTocEmpty">{t('glossary.noHeadings')}</p> : undefined}
          actions={headings.map((heading, headingIndex) => ({
            key: heading.id,
            label: heading.text,
            icon: <Icon name="sort-by-alphabet-light" />,
            onSelect: () => scrollToArticleHeading(headingIndex),
          }))}
        />
        <MobileLibraryActionSheet
          open={articleMenuOpen}
          title={activeArticle.title}
          dismissOnSelect
          onClose={() => setArticleMenuOpen(false)}
          topContent={<div className="glossaryArticleMobileQuickActions"><button type="button" className={`spaceButton ${activeArticle.favourite ? 'active' : ''}`} aria-pressed={activeArticle.favourite} disabled={!navigator.onLine} onClick={() => void toggleFavourite(activeArticle)}><Icon name="star-light" /><span>{t(activeArticle.favourite ? 'glossary.removeFromFavourites' : 'glossary.addToFavourites')}</span></button></div>}
          actions={[
            { key: 'metadata', label: t('glossary.editArticleData'), icon: <Icon name="edit-light" />, disabled: !navigator.onLine, onSelect: openMetadataDialog },
            { key: 'category', label: t('glossary.changeCategory'), icon: <Icon name="notebook-bookmark-light" />, disabled: !navigator.onLine, onSelect: () => openCategoryPicker(activeArticle.categoryId) },
            { key: 'export', label: t('glossary.exportAction'), icon: <Icon name="download-minimalistic-light" />, disabled: !navigator.onLine, onSelect: openArticleExport },
            { key: 'delete', label: t('common.delete'), icon: <Icon name="trash-bin-trash-light" />, danger: true, disabled: !navigator.onLine, onSelect: openArticleDelete },
          ]}
        />
        {exportArticleOpen && (
          <GlossaryArticleExportDialog
            busy={articleExporting}
            error={articleExportError}
            onClose={() => setExportArticleOpen(false)}
            onExport={exportArticle}
          />
        )}
        {metadataDialogOpen && (
          <GlossaryCategoryDialogFrame
            title={t('glossary.editArticleData')}
            busy={metadataSubmitting}
            primaryAction={{
              label: t(metadataSubmitting ? 'common.saving' : 'common.save'),
              icon: <Icon name="diskette-light" />,
              disabled: metadataSubmitting || !metadataTitle.trim(),
              onClick: () => document.querySelector<HTMLFormElement>('#glossary-article-metadata-form')?.requestSubmit(),
            }}
            initialFocusRef={metadataTitleInputRef}
            className="glossaryArticleMetadataDialog"
            onClose={() => setMetadataDialogOpen(false)}
          >
            {(closeDialog) => <form id="glossary-article-metadata-form" className="glossaryArticleMetadataForm mobileHeaderActionForm" onSubmit={(event) => void saveArticleMetadata(event, closeDialog)}>
              <label className="dialogField">
                <span>{t('glossary.articleTitle')}</span>
                <input ref={metadataTitleInputRef} required maxLength={240} value={metadataTitle} onChange={(event) => setMetadataTitle(event.target.value)} />
              </label>
              <label className="dialogField">
                <span>{t('glossary.articleSynopsisOptional')}</span>
                <textarea rows={3} maxLength={2000} value={metadataSynopsis} placeholder={t('glossary.synopsisPlaceholder')} onChange={(event) => setMetadataSynopsis(event.target.value)} />
              </label>
              <GlossaryImagePicker
                label={t('glossary.thumbnail')}
                mode="thumbnail"
                file={metadataThumbnail}
                onChange={setMetadataThumbnail}
                media={metadataThumbnailMedia}
                onMediaChange={setMetadataThumbnailMedia}
                existingUrl={activeArticle.thumbnailUrl ? `${API_BASE}${activeArticle.thumbnailUrl}` : ''}
                removeExisting={metadataRemoveThumbnail}
                onRemoveExistingChange={setMetadataRemoveThumbnail}
                busy={metadataSubmitting && Boolean(metadataThumbnail)}
              />
              <GlossaryImagePicker
                label={t('glossary.articleCover')}
                mode="cover"
                file={metadataCover}
                onChange={setMetadataCover}
                media={metadataCoverMedia}
                onMediaChange={setMetadataCoverMedia}
                existingUrl={activeArticle.coverUrl ? `${API_BASE}${activeArticle.coverUrl}` : ''}
                removeExisting={metadataRemoveCover}
                onRemoveExistingChange={setMetadataRemoveCover}
                busy={metadataSubmitting && Boolean(metadataCover)}
              />
              <footer>
                <button type="button" className="dialogCancel spaceButton" disabled={metadataSubmitting} onClick={closeDialog}>{t('common.cancel')}</button>
                <button type="submit" className="dialogSubmit spaceButton" disabled={metadataSubmitting || !metadataTitle.trim()}>{t(metadataSubmitting ? 'common.saving' : 'common.save')}</button>
              </footer>
            </form>}
          </GlossaryCategoryDialogFrame>
        )}
        {categoryPickerOpen && (
          <GlossaryArticleBottomSheetFrame
            title={t('glossary.changeCategory')}
            busy={categoryChanging}
            className="glossaryCategoryPickerDialog"
            onClose={() => setCategoryPickerOpen(false)}
          >
            {({ close, closing }) => <form onSubmit={(event) => void submitArticleCategory(event, close)}>
              <label className="dialogField">
                <span>{t('glossary.category')}</span>
                <CustomSelect value={categoryDraftId} onChange={(event) => {
                  setCategoryDraftId(event.target.value)
                  setAttributeMoveRevision(null)
                  clearArticleReferenceError()
                }}>
                  {scope.categories.map((category) => <option key={category.id} value={category.id}>{categoryLabel(category)}</option>)}
                </CustomSelect>
              </label>
              {attributeMoveRevision !== null && <p role="alert">{t('glossary.attributes.moveWarning')}</p>}
              {renderArticleReferences()}
              <footer>
                <button type="button" className="dialogCancel spaceButton" disabled={categoryChanging || closing} onClick={close}>{t('common.cancel')}</button>
                <button type="submit" className={`dialogSubmit spaceButton${attributeMoveRevision !== null ? ' danger' : ''}`}
                  disabled={categoryChanging || categoryDraftId === activeArticle.categoryId}>
                  {t(categoryChanging ? 'common.saving' : attributeMoveRevision !== null ? 'glossary.attributes.moveAndClear' : 'common.save')}
                </button>
              </footer>
            </form>}
          </GlossaryArticleBottomSheetFrame>
        )}
        {pendingAttributeAction && (
          <GlossaryAttributeDialog title={t('glossary.attributes.unsaved')} busy={attributeTransitionBusy}
            onClose={() => setPendingAttributeAction(null)}>
            <p>{t('glossary.attributes.unsavedPrompt')}</p>
            <footer className="standardDialogFooter">
              <button type="button" className="dialogCancel spaceButton" disabled={attributeTransitionBusy}
                onClick={() => void continueArticleAction(false)}>{t('glossary.attributes.discard')}</button>
              <button type="button" className="dialogSubmit spaceButton" disabled={attributeTransitionBusy || !navigator.onLine}
                onClick={() => void continueArticleAction(true)}>{t('common.save')}</button>
            </footer>
          </GlossaryAttributeDialog>
        )}
        {deleteArticleOpen && (
          <GlossaryArticleBottomSheetFrame
            role="alertdialog"
            title={t('glossary.deleteArticle')}
            busy={articleSubmitting}
            className="glossaryConfirmDialog"
            onClose={() => setDeleteArticleOpen(false)}
          >
            {({ close, closing, finishAfterExit }) => <div className="standardDialogSection">
              <p>{t('glossary.deleteArticleLead', { title: activeArticle.title })}</p>
              {deleteRelationCount === null && !deleteRelationCountError && (
                <TadpoleLoadingState label={t('glossary.relations.loading')} />
              )}
              {deleteRelationCount !== null && deleteRelationCount > 0 && (
                <p>{t('glossary.relations.articleDeleteCount', { count: deleteRelationCount })}</p>
              )}
              {deleteRelationCountError && (
                <div role="alert">
                  <p>{deleteRelationCountError}</p>
                  {deleteRelationCount === null && <button type="button" className="spaceButton glossaryAttributeAction" onClick={() => {
                    setDeleteRelationCountError('')
                    setDeleteRelationCountRetry((value) => value + 1)
                  }}>{t('glossary.relations.retry')}</button>}
                </div>
              )}
              {renderArticleReferences()}
              <footer className="standardDialogFooter">
                <button type="button" className="dialogCancel spaceButton" disabled={articleSubmitting || closing} onClick={close}>{t('common.cancel')}</button>
                <button type="button" className="dialogSubmit danger spaceButton" disabled={articleSubmitting || closing || deleteRelationCount === null} onClick={() => void deleteArticle(() => finishAfterExit(() => { setDeleteArticleOpen(false); setActiveArticle(null) }))}>{t(articleSubmitting ? 'account.deleting' : 'common.delete')}</button>
              </footer>
            </div>}
          </GlossaryArticleBottomSheetFrame>
        )}
      </section>
    )
  }

  const articleList = !activeArticle && (
    <>
      {mobileSidebarOpen && <div className="glossarySidebarBackdrop" role="presentation" onPointerDown={() => setMobileSidebarOpen(false)} />}
      <main ref={mainScrollRef} className="glossaryMain">
        <header className="glossaryHeader">
          <div className="glossaryHeaderCopy">
            {backToSeries ? (
              <div className="glossarySeriesHeading">{backToSeries}<h1>{title}</h1></div>
            ) : <h1>{title}</h1>}
            <p>{description}</p>
            {scope.scopeType === 'series' && (
              <small className="glossarySeriesScope">
                {t('glossary.sharedSeriesScope', { series: scope.seriesTitle })}
              </small>
            )}
          </div>
          <div className="glossaryHeaderActions">
            <ContextualSearchFilterChip query={search} onClear={() => setSearch('')} />
            <CustomSelect value={sort} aria-label={t('glossary.sort')} onChange={(event) => setSort(event.target.value as GlossarySort)}>
              <option value="az">{t('glossary.sortAz')}</option>
              <option value="za">{t('glossary.sortZa')}</option>
              <option value="updated-desc">{t('glossary.sortNewest')}</option>
              <option value="updated-asc">{t('glossary.sortOldest')}</option>
            </CustomSelect>
            <div className="glossaryLayoutSwitch" role="group" aria-label={t('glossary.layout')}>
              <button type="button" className={`spaceButton ${layout === 'grid' ? 'active' : ''}`} aria-label={t('glossary.grid')} onClick={() => setLayout('grid')}><Icon name="mingcute-layout-grid-line" /></button>
              <button type="button" className={`spaceButton ${layout === 'list' ? 'active' : ''}`} aria-label={t('glossary.list')} onClick={() => setLayout('list')}><Icon name="mingcute-rows-2-line" /></button>
            </div>
            <button type="button" className="primary spaceButton" onClick={startArticleCreation}><Icon name="file-add-light" /> {t('glossary.newArticle')}</button>
          </div>
        </header>
        <nav className="glossaryAlphabet" aria-label={t('glossary.alphabet')}>
          <button type="button" className={`spaceButton ${!initial ? 'active' : ''}`} onClick={() => setInitial('')}>{t('glossary.all')}</button>
          {articlePage.initials.map((letter) => <button key={letter} type="button" className={`spaceButton ${initial === letter ? 'active' : ''}`} onClick={() => setInitial(letter)}>{letter}</button>)}
        </nav>
        <div className="glossaryResults">
          {articleListStatus === 'loading' ? (
            <TadpoleLoadingState className="glossaryDocumentState" label={t('glossary.loading')} />
          ) : articleListStatus === 'failed' ? (
            <p role="status">{t('glossary.loadFailed')}</p>
          ) : articlePage.items.length === 0 ? (
            <div className="glossaryEmpty"><Icon name="notebook-light" /><h2>{t('glossary.emptyTitle')}</h2><p>{t('glossary.emptyLead')}</p></div>
          ) : (
            <div className={`glossaryCards ${layout}`}>
              {articlePage.items.map((article) => (
                <article key={article.id} onClick={() => openArticleFromList(article.id)}>
                  {article.thumbnailUrl ? <PrivateImage src={`${API_BASE}${article.thumbnailUrl}`} alt="" loading="lazy" decoding="async" /> : <div className="glossaryThumbnailPlaceholder"><Icon name="notebook-light" /></div>}
                  <div className="glossaryCardText"><h2>{article.title}</h2>{article.synopsis && <p>{article.synopsis}</p>}<small>{t('glossary.edited', { time: relativeTime(article.updatedAt, i18n.resolvedLanguage ?? 'en') })}</small></div>
                  <button type="button" className={`spaceButton ${article.favourite ? 'active' : ''}`} aria-label={t('glossary.favourite')} onClick={(event) => { event.stopPropagation(); void toggleFavourite(article) }}><Icon name="star-light" /></button>
                </article>
              ))}
            </div>
          )}
          {articlePage.total > articlePage.pageSize && (
            <div className="glossaryPagination">
              <button type="button" className="spaceButton" disabled={articlePage.page <= 1} onClick={() => void loadArticles(articlePage.page - 1)}>{t('glossary.previous')}</button>
              <span>{t('glossary.page', { page: articlePage.page })}</span>
              <button type="button" className="spaceButton" disabled={articlePage.page * articlePage.pageSize >= articlePage.total} onClick={() => void loadArticles(articlePage.page + 1)}>{t('glossary.next')}</button>
            </div>
          )}
        </div>
      </main>
      <nav className="glossaryMobileBottomBar" aria-label={t('glossary.navigation')} ref={mobileBottomBarRef}>
        {mobilePanel === 'alphabet' && (
          <div className="glossaryMobilePanel glossaryMobileAlphabetPanel">
            <button type="button" className={`spaceButton glossaryMobileAllInitials ${!initial ? 'active' : ''}`} onClick={() => { setInitial(''); setMobilePanel(null) }}>{t('glossary.all')}</button>
            {mobileAlphabetRanges.map((range) => (
              <div className="glossaryMobileAlphabetRange" key={range.join('-')}>
                <span>{range.length > 1 ? `${range[0]}–${range.at(-1)}` : range[0]}</span>
                <div>
                  {range.map((letter) => <button key={letter} type="button" className={`spaceButton ${initial === letter ? 'active' : ''}`} onClick={() => { setInitial(letter); setMobilePanel(null) }}>{letter}</button>)}
                </div>
              </div>
            ))}
          </div>
        )}
        {mobilePanel === 'search' && (
          <div className="glossaryMobilePanel glossaryMobileSearchPanel">
            <label className="glossarySearch"><Icon name="magnifer-outline" /><input ref={mobileSearchInputRef} value={search} placeholder={t('glossary.searchPlaceholder')} aria-label={t('glossary.searchPlaceholder')} onChange={(event) => { setSearch(event.target.value); setInitial('') }} />{search && <button type="button" className="spaceButton" aria-label={t('glossary.clearSearch')} onClick={() => setSearch('')}><Icon name="close-light" /></button>}</label>
          </div>
        )}
        {mobilePanel === 'sort' && (
          <div className="glossaryMobilePanel glossaryMobileSortPanel" role="menu">
            {([
              ['az', 'glossary.sortAz'],
              ['za', 'glossary.sortZa'],
              ['updated-desc', 'glossary.sortNewest'],
              ['updated-asc', 'glossary.sortOldest'],
            ] as const).map(([value, label]) => <button key={value} type="button" role="menuitemradio" aria-checked={sort === value} className={`spaceButton ${sort === value ? 'active' : ''}`} onClick={() => { setSort(value); setMobilePanel(null) }}>{t(label)}</button>)}
          </div>
        )}
        <div className="glossaryMobileBottomBarSurface">
          <button type="button" className={`glossaryMobileBarButton spaceButton ${mobileSidebarOpen ? 'active' : ''}`} aria-label={t('glossary.openNavigation')} aria-expanded={mobileSidebarOpen} onClick={() => { setMobileSidebarOpen((open) => !open); setMobilePanel(null) }}><Icon name="sidebar-minimalistic-light" /></button>
          <button type="button" className={`glossaryMobileBarButton spaceButton ${mobilePanel === 'alphabet' ? 'active' : ''}`} aria-label={t('glossary.alphabet')} aria-expanded={mobilePanel === 'alphabet'} onClick={() => toggleMobilePanel('alphabet')}><Icon name="sort-by-alphabet-light" /></button>
          <button type="button" className="glossaryMobilePrimaryAction spaceButton" aria-label={t('glossary.newArticle')} title={t('glossary.newArticle')} onClick={() => { setMobilePanel(null); startArticleCreation() }}><PlusIcon /></button>
          <button type="button" className={`glossaryMobileBarButton spaceButton ${mobilePanel === 'search' ? 'active' : ''}`} aria-label={t('glossary.searchPlaceholder')} aria-expanded={mobilePanel === 'search'} onClick={() => toggleMobilePanel('search')}><Icon name="magnifer-outline" /></button>
          <button type="button" className={`glossaryMobileBarButton spaceButton ${mobilePanel === 'sort' ? 'active' : ''}`} aria-label={t('glossary.sort')} aria-expanded={mobilePanel === 'sort'} onClick={() => toggleMobilePanel('sort')}><Icon name="tuning-2-light" /></button>
        </div>
      </nav>

      {createArticleOpen && (
        <>
          <GlossaryArticleCreateDialogFrame
            title={t(articleImporting ? 'glossary.importArticle' : 'glossary.newArticle')}
            description={t(articleImporting ? 'glossary.importArticleLead' : 'glossary.newArticleLead')}
            busy={articleSubmitting}
            importing={articleImporting}
            creationChoiceOpen={articleCreationChoiceOpen}
            stepDirection={articleStepDirection}
            primaryLabel={t(articleSubmitting ? (articleImporting ? 'glossary.importingArticle' : 'glossary.creating') : articleImporting ? 'glossary.importArticleSubmit' : 'common.continue')}
            primaryDisabled={articleSubmitting || !articleTitle.trim() || !articleCategoryId || (articleImporting && !articleImportFile)}
            initialFocusRef={articleTitleInputRef}
            onImportBack={showArticleDetailsStep}
            onContinue={() => setArticleCreationChoiceOpen(true)}
            onClose={() => {
              if (articleSubmitting && !createdArticleRef.current) return
              setCreateArticleOpen(false)
              setArticleCreationChoiceOpen(false)
              const createdArticle = createdArticleRef.current
              createdArticleRef.current = null
              if (createdArticle) {
                setActiveArticle(createdArticle)
                setArticleTab('overview')
                setArticleEditing(true)
              }
            }}
          >
            {(closeDialog) => <form id="glossary-article-create-form" ref={articleCreateFormRef} className="glossaryArticleCreateForm mobileHeaderActionForm" onSubmit={(event) => void createArticle(event, closeDialog)}>
              <div className={`glossaryCreationStep ${articleStepDirection === 'forward' ? 'enterFromRight' : ''}`} hidden={!articleImporting}>
                <GlossaryArticleImportStep file={articleImportFile} busy={articleSubmitting} onChange={setArticleImportFile} />
              </div>
              <div className={`glossaryArticleDetailsStep glossaryCreationStep ${articleStepDirection === 'back' ? 'enterFromLeft' : ''}`} hidden={articleImporting}>
                <label className="dialogField"><span>{t('glossary.articleTitle')}</span><input ref={articleTitleInputRef} required maxLength={240} value={articleTitle} onChange={(event) => setArticleTitle(event.target.value)} /></label>
                <label className="dialogField"><span>{t('glossary.articleSynopsisOptional')}</span><textarea rows={3} maxLength={2000} value={articleSynopsis} onChange={(event) => setArticleSynopsis(event.target.value)} /></label>
                <label className="dialogField"><span>{t('glossary.category')}</span><CustomSelect required value={articleCategoryId} onChange={(event) => setArticleCategoryId(event.target.value)}>{scope.categories.map((category) => <option key={category.id} value={category.id}>{categoryLabel(category)}</option>)}</CustomSelect></label>
                <GlossaryImagePicker label={t('glossary.thumbnail')} mode="thumbnail" file={articleThumbnail} onChange={setArticleThumbnail} media={articleThumbnailMedia} onMediaChange={setArticleThumbnailMedia} busy={articleSubmitting && Boolean(articleThumbnail)} />
                <GlossaryImagePicker label={t('glossary.articleCover')} mode="cover" file={articleCover} onChange={setArticleCover} media={articleCoverMedia} onMediaChange={setArticleCoverMedia} busy={articleSubmitting && Boolean(articleCover)} />
              </div>
              <footer>
                {articleImporting ? (
                  <button type="button" className="glossaryDialogImportAction spaceButton" disabled={articleSubmitting} onClick={showArticleDetailsStep}><Icon name="arrow-left-1" /> {t('glossary.importBack')}</button>
                ) : (
                  <button type="button" className="glossaryDialogImportAction spaceButton" disabled={articleSubmitting || !articleTitle.trim() || !articleCategoryId} onClick={showArticleImportStep}><Icon name="archive-up-light" /> {t('glossary.importAction')}</button>
                )}
                <button type="button" className="dialogCancel spaceButton" disabled={articleSubmitting} onClick={closeDialog}>{t('common.cancel')}</button>
                <button type="submit" className="dialogSubmit spaceButton" disabled={articleSubmitting || !articleTitle.trim() || !articleCategoryId || (articleImporting && !articleImportFile)}>{t(articleSubmitting ? (articleImporting ? 'glossary.importingArticle' : 'glossary.creating') : (articleImporting ? 'glossary.importArticleSubmit' : 'glossary.createAndEdit'))}</button>
              </footer>
            </form>}
          </GlossaryArticleCreateDialogFrame>
          <MobileLibraryActionSheet
            open={articleCreationChoiceOpen}
            title={t('glossary.chooseCreationPath')}
            dismissOnSelect
            onClose={() => setArticleCreationChoiceOpen(false)}
            actions={[
              {
                key: 'create',
                label: t('glossary.createArticleChoice'),
                icon: <Icon name="notebook-light" />,
                onSelect: () => {
                  createArticleWithoutImportRef.current = true
                  articleCreateFormRef.current?.requestSubmit()
                },
              },
              {
                key: 'import',
                label: t('glossary.importArticleChoice'),
                icon: <Icon name="archive-up-light" />,
                onSelect: showArticleImportStep,
              },
            ]}
          />
        </>
      )}
    </>
  )

  return (
    <section className={['glossaryPage collapsibleSidebarPage',
      sidebarCollapsed && 'sidebarCollapsed', activeArticle && 'withGlossaryArticle'].filter(Boolean).join(' ')}>
      <aside {...sidebarPreviewProps} className={`glossarySidebar collapsibleSectionSidebar ${mobileSidebarOpen ? 'mobileOpen' : ''}`} aria-label={t('glossary.navigation')}>
        <div className="glossarySidebarBody">
          <button type="button" className={`sectionNavigationButton spaceButton ${view === 'all' ? 'active' : ''}`} title={t('glossary.mainPage')} onClick={() => selectView('all')}><Icon name="notebook-light" /> <span>{t('glossary.mainPage')}</span></button>
          <div className="glossaryCategoryList">
            {scope.categories.filter((category) => !category.hidden).map((category) => (
              <div key={category.id} className={view === `category:${category.id}` ? 'active' : ''}>
                <button type="button" className="sectionNavigationButton spaceButton" title={categoryLabel(category)} onClick={() => selectView(`category:${category.id}`)}>
                  <GlossaryCategoryIcon category={category} /> <span>{categoryLabel(category)}</span>
                </button>
                <button type="button" className="categoryAction spaceButton" aria-label={category.systemKey ? t('glossary.hideCategory') : t('glossary.editCategory')} onClick={() => category.systemKey ? void toggleSystemCategory(category) : openEditCategory(category)}>
                  <Icon name={category.systemKey ? 'eye-light' : 'menu-dots-light'} />
                </button>
              </div>
            ))}
          </div>
          <button type="button" className="newCategory sectionNavigationButton spaceButton" title={t('glossary.newCategory')} onClick={openCreateCategory}><Icon name="sign-plus-light" /> <span>{t('glossary.newCategory')}</span></button>
          <button type="button" className="manageCategories sectionNavigationButton spaceButton" title={t('glossary.manageCategories')} onClick={() => { setEditingCategory(null); setCategoryDialog('manage') }}><Icon name="settings-light" /> <span>{t('glossary.manageCategories')}</span></button>
          <hr />
          <small>{t('glossary.filters')}</small>
          <button type="button" className={`sectionNavigationButton spaceButton ${view === 'favourites' ? 'active' : ''}`} title={t('glossary.favourites')} onClick={() => selectView('favourites')}><Icon name="star-light" /> <span>{t('glossary.favourites')}</span></button>
          <button type="button" className={`sectionNavigationButton spaceButton ${view === 'recent' ? 'active' : ''}`} title={t('glossary.recentlyEdited')} onClick={() => selectView('recent')}><Icon name="history-light" /> <span>{t('glossary.recentlyEdited')}</span></button>
        </div>
        <SectionSidebarToggle
          collapsed={sidebarCollapsed}
          collapseLabel={t('common.collapseSidebar')}
          expandLabel={t('common.expandSidebar')}
          onToggle={toggleSidebar}
        />
        <button type="button" className="glossaryMobileSidebarClose spaceButton" onClick={() => setMobileSidebarOpen(false)}>
          <Icon name="arrow-left-1" />
          <span>{t('glossary.collapseSidebar')}</span>
        </button>
      </aside>
      {activeArticle ? renderArticle(activeArticle, scope) : articleList}
      {managedAttributeCategory && <GlossaryAttributeManager
        apiPath={apiPath}
        categoryId={managedAttributeCategory.id}
        categoryName={categoryLabel(managedAttributeCategory)}
        onClose={() => {
          if (activeArticle?.categoryId === managedAttributeCategory.id) {
            setAttributeDefinitionsRefresh((current) => current + 1)
          }
          setManagedAttributeCategory(null)
          setCategoryDialog('manage')
        }}
      />}
      {categoryDialog && (
        <GlossaryCategoryDialogFrame
          title={t(editingCategory ? 'glossary.editCategory' : categoryDialog === 'create' ? 'glossary.newCategory' : 'glossary.manageCategories')}
          description={categoryDialog === 'create' && !editingCategory ? t('glossary.newCategoryLead') : undefined}
          busy={categorySubmitting}
          primaryAction={categoryDialog === 'manage' && !editingCategory ? undefined : {
            label: t(categorySubmitting ? 'common.saving' : 'common.save'),
            icon: <Icon name="diskette-light" />,
            disabled: categorySubmitting || !categoryName.trim(),
            onClick: () => document.querySelector<HTMLFormElement>('#glossary-category-form')?.requestSubmit(),
          }}
          initialFocusRef={categoryDialog === 'manage' && !editingCategory ? undefined : categoryNameInputRef}
          onClose={() => {
            if (categorySubmitting) return
            setCategoryDialog(null)
            setEditingCategory(null)
          }}
        >
          {(closeDialog) => categoryDialog === 'manage' && !editingCategory ? (
            <div className="standardDialogSection glossaryCategoryManager">
              <section className="glossaryCategoryGroup">
                <h3>{t('glossary.systemCategoriesTitle')}</h3>
                <div className="glossaryCategoryRows">
                  {scope.categories.filter((category) => category.systemKey).map((category) => (
                    <div className="glossaryCategoryManagerRow withAttributeAction" key={category.id}>
                      <span className="glossaryCategoryManagerIcon"><GlossaryCategoryIcon category={category} /></span>
                      <span className="glossaryCategoryManagerCopy"><strong>{categoryLabel(category)}</strong><small>{t(category.hidden ? 'glossary.categoryHidden' : 'glossary.categoryVisible')}</small></span>
                      <button type="button" className="spaceButton" onClick={() => {
                        setCategoryDialog(null)
                        setManagedAttributeCategory(category)
                      }}>{t('glossary.attributes.manage')}</button>
                      <button type="button" className="spaceButton" onClick={() => void toggleSystemCategory(category)}>{t(category.hidden ? 'glossary.show' : 'glossary.hide')}</button>
                    </div>
                  ))}
                </div>
              </section>
              <section className="glossaryCategoryGroup">
                <h3>{t('glossary.customCategoriesTitle')}</h3>
                <div className="glossaryCategoryRows">
                  {scope.categories.filter((category) => !category.systemKey).map((category) => (
                    <div className="glossaryCategoryManagerRow withAttributeAction" key={category.id}>
                      <span className="glossaryCategoryManagerIcon"><GlossaryCategoryIcon category={category} /></span>
                      <span className="glossaryCategoryManagerCopy"><strong>{category.name}</strong><small>{t('glossary.customCategory')}</small></span>
                      <button type="button" className="spaceButton" onClick={() => {
                        setCategoryDialog(null)
                        setManagedAttributeCategory(category)
                      }}>{t('glossary.attributes.manage')}</button>
                      <button type="button" className="spaceButton" onClick={() => openEditCategory(category)}>{t('glossary.edit')}</button>
                    </div>
                  ))}
                  {!scope.categories.some((category) => !category.systemKey) && <p className="glossaryCategoryManagerEmpty">{t('glossary.noCustomCategories')}</p>}
                </div>
              </section>
              <footer className="standardDialogFooter">
                <button type="button" className="dialogCancel spaceButton" onClick={closeDialog}>{t('common.close')}</button>
              </footer>
            </div>
          ) : (
            <form id="glossary-category-form" className="glossaryCategoryForm mobileHeaderActionForm" onSubmit={(event) => void saveCategory(event, closeDialog)}>
              <label className="dialogField"><span>{t('glossary.categoryName')}</span><input ref={categoryNameInputRef} required maxLength={80} value={categoryName} onChange={(event) => setCategoryName(event.target.value)} /></label>
              <label className="dialogField"><span>{t('glossary.categoryDescriptionOptional')}</span><textarea rows={3} maxLength={500} value={categoryDescription} onChange={(event) => setCategoryDescription(event.target.value)} /></label>
              <label className="dialogField"><span>{t('glossary.searchIcons')}</span><input value={iconSearch} onChange={(event) => { setIconSearch(event.target.value); setIconLimit(ICON_PAGE_SIZE) }} /></label>
              <div className="glossaryIconChooser">
                <div className="glossaryIconPicker">
                  {filteredCategoryIcons.slice(0, iconLimit).map((id) => <button key={id} type="button" className={`spaceButton ${categoryIcon === id ? 'active' : ''}`} aria-label={t('glossary.selectIcon')} aria-pressed={categoryIcon === id} onClick={() => setCategoryIcon(id)}><GlossaryGameIcon name={id} /></button>)}
                </div>
                {filteredCategoryIcons.length > iconLimit && <button type="button" className="glossaryLoadMoreIcons spaceButton" onClick={() => setIconLimit((limit) => limit + ICON_PAGE_SIZE)}>{t('glossary.loadMoreIcons')}</button>}
                <small className="glossaryIconAttribution">
                  <a href="https://game-icons.net/" target="_blank" rel="noreferrer">{t('glossary.gameIconsAttribution')}</a>
                  {' · '}
                  <a href="https://creativecommons.org/licenses/by/3.0/" target="_blank" rel="noreferrer">CC BY 3.0</a>
                </small>
              </div>
              {editingCategory && <button type="button" className="glossaryMobileCategoryDanger spaceButton" disabled={categorySubmitting} onClick={() => setDeletingCategory(editingCategory)}><Icon name="trash-bin-trash-light" />{t('common.delete')}</button>}
              <footer>
                {editingCategory && <button type="button" className="glossaryDialogDangerAction dialogSubmit danger spaceButton" disabled={categorySubmitting} onClick={() => setDeletingCategory(editingCategory)}>{t('common.delete')}</button>}
                <button type="button" className="dialogCancel spaceButton" onClick={closeDialog}>{t('common.cancel')}</button>
                <button type="submit" className="dialogSubmit spaceButton" disabled={categorySubmitting || !categoryName.trim()}>{t('common.save')}</button>
              </footer>
            </form>
          )}
        </GlossaryCategoryDialogFrame>
      )}

      {deletingCategory && (
        <ActionDialog
          variant="structured"
          role="alertdialog"
          title={t('glossary.deleteCategory')}
          closeLabel={t('common.close')}
          busy={categorySubmitting}
          className="glossaryConfirmDialog"
          onClose={() => !categorySubmitting && setDeletingCategory(null)}
        >
          <div className="standardDialogSection">
            <p>{t('glossary.deleteCategoryLead', { name: deletingCategory.name })}</p>
            <footer className="standardDialogFooter">
              <button type="button" className="dialogCancel spaceButton" disabled={categorySubmitting} onClick={() => setDeletingCategory(null)}>{t('common.cancel')}</button>
              <button type="button" className="dialogSubmit danger spaceButton" disabled={categorySubmitting} onClick={() => void deleteCategory(deletingCategory)}>{t(categorySubmitting ? 'account.deleting' : 'common.delete')}</button>
            </footer>
          </div>
        </ActionDialog>
      )}
    </section>
  )
}
