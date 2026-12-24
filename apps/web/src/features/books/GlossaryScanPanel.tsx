import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { API_BASE, ApiError, apiRequest } from '../../api/client'
import { Icon } from '../../icons/Icon'
import type { GlossaryScanPayload } from '../../types'
import { PrivateImage } from '../shared/PrivateImage'
import { TadpoleLoadingState } from '../shared/TadpoleLoadingState'
import type { GlossaryArticleSummary } from './GlossaryTypes'

type Props = {
  apiPath: string
  documentItemId: string | null
  saveSignal: number
  articles: GlossaryArticleSummary[]
  linkedIds: Set<string>
  search: string
  categoryLabel: (categoryId: string) => string
  prepareAnalysis: () => Promise<number | null>
  openArticle: (articleId: string) => void
  setLinked: (article: GlossaryArticleSummary, linked: boolean) => Promise<void>
}

export function GlossaryScanPanel({
  apiPath,
  documentItemId,
  saveSignal,
  articles,
  linkedIds,
  search,
  categoryLabel,
  prepareAnalysis,
  openArticle,
  setLinked,
}: Props) {
  const { t, i18n } = useTranslation()
  const [data, setData] = useState<GlossaryScanPayload | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [showHidden, setShowHidden] = useState(false)
  const requestId = useRef(0)
  const writing = useRef(false)
  const params = new URLSearchParams(documentItemId ? { documentItemId } : {})
  const path = `${apiPath}/document-scan/`
  const readPath = `${path}?${params}`
  const pending = data?.status === 'queued' || data?.status === 'running'

  const refresh = useCallback(async () => {
    if (writing.current) return
    const id = ++requestId.current
    try {
      const payload = await apiRequest<GlossaryScanPayload>(readPath)
      if (requestId.current !== id) return
      setData(payload)
      setError('')
    } catch (err) {
      if (requestId.current !== id) return
      setError(err instanceof ApiError ? t(`errors.${err.code}`, { defaultValue: t('glossaryScan.loadFailed') }) : t('glossaryScan.loadFailed'))
    }
  }, [readPath, t])

  useEffect(() => {
    const timerId = window.setTimeout(() => void refresh(), 0)
    return () => {
      window.clearTimeout(timerId)
      requestId.current += 1
    }
  }, [refresh, saveSignal])

  useEffect(() => {
    const intervalId = window.setInterval(() => {
      if (!document.hidden) void refresh()
    }, pending ? 1800 : 15000)
    window.addEventListener('focus', refresh)
    return () => {
      window.clearInterval(intervalId)
      window.removeEventListener('focus', refresh)
    }
  }, [pending, refresh])

  async function update(method: 'POST' | 'PATCH', fields?: { articleId: string; hidden: boolean }) {
    if (writing.current) return
    writing.current = true
    ++requestId.current
    setBusy(true)
    setError('')
    try {
      const expectedGeneration = method === 'POST' ? await prepareAnalysis() : undefined
      if (expectedGeneration === null) {
        setError(t('glossaryScan.saveRequired'))
        return
      }
      const payload = await apiRequest<GlossaryScanPayload>(path, {
        method,
        body: JSON.stringify({ documentItemId, expectedGeneration, ...fields }),
      })
      setData(payload)
    } catch (err) {
      setError(err instanceof ApiError ? t(`errors.${err.code}`, { defaultValue: t('glossaryScan.updateFailed') }) : t('glossaryScan.updateFailed'))
    } finally {
      writing.current = false
      setBusy(false)
    }
  }

  const byId = new Map(articles.map((article) => [article.id, article]))
  const query = search.trim().toLocaleLowerCase()
  const contains = (article: GlossaryArticleSummary) => (
    !query || article.title.toLocaleLowerCase().includes(query)
    || article.synopsis.toLocaleLowerCase().includes(query)
  )
  const groups = [false, true].map((review) => ({
    review,
    matches: (data?.matches ?? []).flatMap((match) => {
      const article = byId.get(match.articleId)
      return article && contains(article) && match.requiresReview === review ? [{ article, match }] : []
    }),
  }))
  const hidden = (data?.hiddenArticleIds ?? []).flatMap((id) => {
    const article = byId.get(id)
    return article && contains(article) ? [article] : []
  })
  const displayStatus = data?.status === 'queued' ? t('glossaryScan.queued')
    : data?.status === 'running' ? t('glossaryScan.running')
      : data?.status === 'failed' ? t('glossaryScan.failed') : ''
  const formatter = new Intl.NumberFormat(i18n.resolvedLanguage)

  if (!data && !error) {
    return <TadpoleLoadingState className="inspectorEmptyState glossaryInspectorLoading" label={t('glossaryInspector.loading')} />
  }

  return (
    <div className="glossaryInspectorResults glossaryScan">
      <div className="glossaryScanActions">
        <button type="button" className="spaceButton" disabled={busy || pending} onClick={() => void update('POST')}>
          <Icon name="restart-light" />
          {data?.finishedAt ? t('glossaryScan.refresh') : t('glossaryScan.run')}
        </button>
        {(showHidden || !!data?.hiddenArticleIds.length) && (
          <button type="button" className="spaceButton" aria-pressed={showHidden} onClick={() => setShowHidden(!showHidden)}>
            {t(showHidden ? 'glossaryScan.showResults' : 'glossaryScan.showHidden')}
          </button>
        )}
      </div>
      {(displayStatus || error) && (
        <p className="glossaryScanStatus" role={error ? 'alert' : 'status'}>{error || displayStatus}</p>
      )}
      {(data?.stale || data?.status === 'stale') && (
        <p className="glossaryScanStatus" role="status">{t('glossaryScan.stale')}</p>
      )}
      {showHidden ? (
        <div className="glossaryInspectorCards">
          {hidden.map((article) => (
            <article key={article.id} className="glossaryScanHiddenCard">
              <button type="button" className="glossaryInspectorOpen spaceButton" onClick={() => openArticle(article.id)}>
                <span><strong>{article.title}</strong><small>{categoryLabel(article.categoryId)}</small></span>
              </button>
              <button type="button" className="spaceButton" disabled={busy}
                onClick={() => void update('PATCH', { articleId: article.id, hidden: false })}>
                {t('glossaryScan.restore')}
              </button>
            </article>
          ))}
        </div>
      ) : groups.some((group) => group.matches.length > 0) ? (
        groups.map(({ review, matches }) => matches.length > 0 && (
          <section className="glossaryInspectorGroup" key={String(review)}>
            <h3>{t(review ? 'glossaryScan.review' : 'glossaryScan.highConfidence')}</h3>
            <div className="glossaryInspectorCards">
              {matches.map(({ article, match }) => {
                const linked = linkedIds.has(article.id)
                const linkLabel = t(linked ? 'glossaryInspector.unlink' : 'glossaryInspector.link')
                const hideLabel = t('glossaryScan.hide')
                return (
                  <article key={article.id} className="glossaryScanCard">
                    <button type="button" className="glossaryInspectorOpen spaceButton" onClick={() => openArticle(article.id)}>
                      {article.thumbnailUrl
                        ? <PrivateImage src={`${API_BASE}${article.thumbnailUrl}`} alt="" loading="lazy" decoding="async" />
                        : <span className="glossaryInspectorThumbnailPlaceholder"><Icon name="notebook-light" /></span>}
                      <span>
                        <strong>{article.title}</strong>
                        <small>{categoryLabel(article.categoryId)} · {t('glossaryScan.mentions', { count: match.count, formatted: formatter.format(match.count) })}</small>
                      </span>
                    </button>
                    <button type="button" className={`spaceButton ${linked ? 'linked' : ''}`} aria-label={linkLabel} title={linkLabel} onClick={() => void setLinked(article, !linked)}>
                      <Icon name={linked ? 'check-circle-1-light' : 'link-minimalistic-light'} />
                    </button>
                    <button type="button" className="spaceButton" disabled={busy} aria-label={hideLabel} title={hideLabel}
                      onClick={() => void update('PATCH', { articleId: article.id, hidden: true })}>
                      <Icon name="close-light" />
                    </button>
                    {match.examples.length > 0 && (
                      <div className="glossaryScanExamples">
                        {match.examples.map((example, index) => (
                          <p key={index}>{example.before}<strong>{example.mention}</strong>{example.after}</p>
                        ))}
                      </div>
                    )}
                  </article>
                )
              })}
            </div>
          </section>
        ))
      ) : !pending && !error && (
        <p className="glossaryScanStatus">{t(data?.finishedAt ? 'glossaryScan.noResults' : 'glossaryScan.noScan')}</p>
      )}
    </div>
  )
}
