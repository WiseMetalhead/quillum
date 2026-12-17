import { lazy, Suspense, useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { loadGlossaryPage } from '../../AppPageLoader'
import { ApiError, apiRequest } from '../../api/client'
import { TadpoleLoadingState } from '../shared/TadpoleLoadingState'
import type { Manuscript } from './ManuscriptTypes'
import { EditorScaffoldSkeleton } from './EditorSkeleton'
import {
  loadManuscriptEditorPage,
  preloadManuscriptEditor,
} from './ManuscriptEditorLoader'
import './ManuscriptSpace.css'
import { manuscriptDetailEndpoint, type ManuscriptAccessMode } from './ManuscriptEndpoints'

export type ManuscriptSpaceView = 'dashboard' | 'planner' | 'boards' | 'glossary' | 'editor'

const ManuscriptEditorPage = lazy(loadManuscriptEditorPage)
const GlossaryPage = lazy(loadGlossaryPage)
const ManuscriptDashboard = lazy(() => import('./ManuscriptDashboard').then((module) => ({ default: module.ManuscriptDashboard })))
const PlannerPage = lazy(() => import('./PlannerPage').then((module) => ({ default: module.PlannerPage })))
const BoardsPage = lazy(() => import('./BoardsPage').then((module) => ({ default: module.BoardsPage })))

type ManuscriptSpaceProps = {
  userId: number
  manuscriptId: string
  view: ManuscriptSpaceView
  routeSearch: string
  onError: (error: string) => void
  onMessage: (message: string) => void
  onViewChange: (view: ManuscriptSpaceView) => void
  onOfflineModeChange: (offline: boolean) => void
  canOwn: boolean
  canEdit: boolean
  accessHint: ManuscriptAccessMode | null
  onAccessResolved: (id: string, mode: ManuscriptAccessMode) => void
  onAccessLost: () => void
}

let recentManuscriptWrite = Promise.resolve()

function rememberOpenedManuscript(mode: ManuscriptAccessMode, id: string) {
  const role = mode === 'owner' ? 'author' : 'editor'
  recentManuscriptWrite = recentManuscriptWrite.then(async () => {
    await apiRequest(`/api/auth/workspaces/${role}/recent-manuscript/${id}/`, {
      method: 'POST',
      invalidateQueryCache: false,
      signal: AbortSignal.timeout(10_000),
    })
  }).catch(() => undefined)
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export function ManuscriptSpace({
  userId,
  manuscriptId,
  view,
  routeSearch,
  onError,
  onMessage,
  onViewChange,
  onOfflineModeChange,
  canOwn,
  canEdit,
  accessHint,
  onAccessResolved,
  onAccessLost,
}: ManuscriptSpaceProps) {
  const { t, i18n } = useTranslation()
  const [manuscript, setManuscript] = useState<Manuscript | null>(null)
  const [initialAccessHint] = useState(accessHint)
  const [accessMode, setAccessMode] = useState<ManuscriptAccessMode | null>(null)
  const effectiveView = accessMode === 'editor' ? 'editor' : view
  const [loadFailed, setLoadFailed] = useState(false)
  const [editorTarget, setEditorTarget] = useState<{
    manuscriptId: string
    itemId: string | null
  } | null>(null)
  const routeParams = useMemo(() => new URLSearchParams(routeSearch), [routeSearch])
  const requestedItemId = effectiveView === 'editor' ? routeParams.get('item') : null
  const routeDocumentItemId = requestedItemId && UUID_PATTERN.test(requestedItemId)
    ? requestedItemId
    : null
  const requestedDialog = effectiveView === 'editor' ? routeParams.get('dialog') : null
  const routeEditorDialog = accessMode === 'owner' && (requestedDialog === 'share' || requestedDialog === 'export')
    ? requestedDialog
    : null
  const requestedInspector = effectiveView === 'editor' ? routeParams.get('inspector') : null
  const requestedAnnotation = effectiveView === 'editor' ? routeParams.get('annotation') : null
  const routeAnnotationId = requestedInspector === 'comments'
    && requestedAnnotation
    && UUID_PATTERN.test(requestedAnnotation)
    ? requestedAnnotation
    : null
  const routeArticleId = view === 'glossary' ? routeParams.get('article') : null
  const routeNoteId = view === 'boards' ? routeParams.get('note') : null

  useEffect(() => {
    const controller = new AbortController()

    function fetchManuscript(mode: ManuscriptAccessMode) {
      return apiRequest<{ manuscript: Manuscript }>(manuscriptDetailEndpoint(manuscriptId, mode), {
        signal: controller.signal,
      })
    }

    async function loadManuscript() {
      let mode: ManuscriptAccessMode = canOwn && !(canEdit && initialAccessHint === 'editor') ? 'owner' : 'editor'
      try {
        const payload = await fetchManuscript(mode).catch((err: unknown) => {
          if (mode !== 'owner' || !canEdit || !(err instanceof ApiError) || err.status !== 404) throw err
          mode = 'editor'
          return fetchManuscript(mode)
        })
        if (controller.signal.aborted) return
        setManuscript(payload.manuscript)
        setAccessMode(mode)
        onAccessResolved(manuscriptId, mode)
        if (navigator.onLine) rememberOpenedManuscript(mode, payload.manuscript.id)
      } catch (err) {
        if (controller.signal.aborted) return
        if (err instanceof ApiError && err.status === 404) {
          onAccessLost()
          return
        }
        setLoadFailed(true)
        onError(err instanceof Error ? err.message : i18n.t('editorShell.loadManuscriptFailed'))
      }
    }
    void loadManuscript()
    return () => controller.abort()
  }, [canEdit, canOwn, i18n, initialAccessHint, manuscriptId, onAccessLost, onAccessResolved, onError])

  useEffect(() => {
    if (!manuscript || effectiveView === 'editor') return
    const timer = window.setTimeout(preloadManuscriptEditor, 250)
    return () => window.clearTimeout(timer)
  }, [effectiveView, manuscript])

  if (loadFailed) {
    return <div className="manuscriptPageState">{t('editorShell.manuscriptOpenFailed')}</div>
  }
  if (!manuscript || !accessMode) {
    return <TadpoleLoadingState className="manuscriptPageState" label={t('editorShell.loadingManuscript')} />
  }
  if (effectiveView === 'editor') return (
    <Suspense fallback={<EditorScaffoldSkeleton />}>
      <ManuscriptEditorPage
        userId={userId}
        manuscript={manuscript}
        initialDocumentItemId={routeDocumentItemId ?? (editorTarget?.manuscriptId === manuscriptId ? editorTarget.itemId : null)}
        initialDialog={routeEditorDialog}
        initialAnnotationId={routeAnnotationId}
        onManuscriptChange={setManuscript}
        onError={onError}
        onMessage={onMessage}
        onOfflineModeChange={onOfflineModeChange}
        accessMode={accessMode}
        onAccessLost={onAccessLost}
      />
    </Suspense>
  )
  const loadingView = <TadpoleLoadingState className="manuscriptPageState" label={t('common.loading')} />
  if (view === 'planner') return (
    <Suspense fallback={loadingView}>
      <PlannerPage
        manuscript={manuscript}
        onManuscriptChange={setManuscript}
        onError={onError}
        onOpenEditorDocument={(itemId) => {
          setEditorTarget({ manuscriptId, itemId })
          onViewChange('editor')
        }}
      />
    </Suspense>
  )
  if (view === 'boards') return (
    <Suspense fallback={loadingView}>
      <BoardsPage manuscript={manuscript} initialNoteId={routeNoteId} onError={onError} />
    </Suspense>
  )
  if (view === 'glossary') return (
    <Suspense fallback={<TadpoleLoadingState className="manuscriptPageState" label={t('glossary.loading')} />}>
      <GlossaryPage
        userId={userId}
        apiPath={`/api/manuscripts/${manuscript.id}/glossary`}
        draftScopeId={manuscript.id}
        initialArticleId={routeArticleId}
        onError={onError}
      />
    </Suspense>
  )
  return (
    <Suspense fallback={loadingView}>
      <ManuscriptDashboard
        manuscript={manuscript}
        onManuscriptChange={setManuscript}
        onError={onError}
        onOpenEditorDocument={(itemId) => {
          setEditorTarget({ manuscriptId, itemId })
          onViewChange('editor')
        }}
      />
    </Suspense>
  )
}
