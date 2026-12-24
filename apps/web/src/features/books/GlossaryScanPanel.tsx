import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { API_BASE, ApiError, apiRequest } from '../../api/client'
import { Icon } from '../../icons/Icon'
import type { GlossaryScanPayload } from '../../types'
import { PrivateImage } from '../shared/PrivateImage'
import { TadpoleLoadingState } from '../shared/TadpoleLoadingState'
import { GlossaryCardActions } from './GlossaryCardActions'
import type { GlossaryActiveHighlight } from './GlossaryMentionHighlight'
import type { GlossaryArticleSummary } from './GlossaryTypes'

export type GlossaryScanFilter = 'unlinked' | 'linked' | 'hidden'

const filters = [
  { id: 'linked', label: 'glossaryScan.showLinked' },
  { id: 'hidden', label: 'glossaryScan.showHidden' },
] as const

type Props = {
  apiPath: string
  documentItemId: string | null
  saveSignal: number
  articles: GlossaryArticleSummary[]
  linkedIds: Set<string>
  filter: GlossaryScanFilter
  onFilterChange: (filter: GlossaryScanFilter) => void
  search: string
  categoryLabel: (categoryId: string) => string
  prepareAnalysis: () => Promise<number | null>
  activeHighlight: GlossaryActiveHighlight | null
  highlightBusy: boolean
  toggleHighlight: (articleId: string) => void
  clearHighlight: () => void
  openArticle: (articleId: string) => void
  setLinked: (article: GlossaryArticleSummary, linked: boolean) => Promise<void>
}

export function GlossaryScanPanel({
  apiPath,
  documentItemId,
  saveSignal,
  articles,
  linkedIds,
  filter,
  onFilterChange,
  search,
  categoryLabel,
  prepareAnalysis,
  activeHighlight,
  highlightBusy,
  toggleHighlight,
  clearHighlight,
  openArticle,
  setLinked,
}: Props) {
  const { t, i18n } = useTranslation()
  const [data, setData] = useState<GlossaryScanPayload | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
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

  useEffect(() => {
    if (activeHighlight?.source === 'found' && data
      && (data.stale || !data.matches.some((match) => match.articleId === activeHighlight.articleId))) {
      clearHighlight()
    }
  }, [activeHighlight, clearHighlight, data])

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
  const matches = (data?.matches ?? []).flatMap((match) => {
    const article = byId.get(match.articleId)
    if (!article || !contains(article) || linkedIds.has(article.id) !== (filter === 'linked')) return []
    return [{ article, match }]
  })
  const groups = filter === 'linked' ? [{ id: 'linked', label: null, matches }] : [
    { id: 'confident', label: 'glossaryScan.highConfidence', matches: matches.filter(({ match }) => !match.requiresReview) },
    { id: 'review', label: 'glossaryScan.review', matches: matches.filter(({ match }) => match.requiresReview) },
  ]
  const hidden = (data?.hiddenArticleIds ?? []).flatMap((id) => {
    const article = byId.get(id)
    return article && contains(article) ? [article] : []
  })
  const displayStatus = data?.status === 'queued' ? t('glossaryScan.queued')
    : data?.status === 'running' ? t('glossaryScan.running')
      : data?.status === 'failed' ? t('glossaryScan.failed') : ''
  const formatter = new Intl.NumberFormat(i18n.resolvedLanguage)
  let emptyMessage = 'glossaryScan.noScan'
  if (filter === 'hidden') emptyMessage = 'glossaryScan.noHidden'
  else if (filter === 'linked') emptyMessage = 'glossaryScan.noLinked'
  else if (data?.finishedAt) {
    emptyMessage = data.matches.length || data.hiddenArticleIds.length
      ? 'glossaryScan.noUnlinked' : 'glossaryScan.noResults'
  }

  if (!data && !error) {
    return <TadpoleLoadingState className="inspectorEmptyState glossaryInspectorLoading" label={t('glossaryInspector.loading')} />
  }

  return (
    <div className="glossaryScan">
      <div className="glossaryScanActions">
        <button type="button" className="spaceButton" disabled={busy || highlightBusy || pending} onClick={() => void update('POST')}>
          <Icon name="restart-light" />
          <span>{data?.finishedAt ? t('glossaryScan.refresh') : t('glossaryScan.run')}</span>
        </button>
        {filters.map(({ id, label }) => (
          <button key={id} type="button" className="spaceButton" aria-pressed={filter === id}
            onClick={() => onFilterChange(filter === id ? 'unlinked' : id)}>
            {t(label)}
          </button>
        ))}
      </div>
      <div className="glossaryInspectorResults">
        {(displayStatus || error) && (
          <p className="glossaryScanStatus" role={error ? 'alert' : 'status'}>{error || displayStatus}</p>
        )}
        {(data?.stale || data?.status === 'stale') && (
          <p className="glossaryScanStatus" role="status">{t('glossaryScan.stale')}</p>
        )}
        {filter === 'hidden' && hidden.length > 0 ? (
          <div className="glossaryInspectorCards">
            {hidden.map((article) => (
              <article key={article.id} className="glossaryScanHiddenCard">
                <button type="button" className="glossaryInspectorOpen spaceButton" onClick={() => openArticle(article.id)}>
                  <span><strong>{article.title}</strong><small>{categoryLabel(article.categoryId)}</small></span>
                </button>
                <GlossaryCardActions title={article.title} disabled={busy || highlightBusy}
                  visibility={{ hidden: true, toggle: () => void update('PATCH', { articleId: article.id, hidden: false }) }} />
              </article>
            ))}
          </div>
        ) : filter !== 'hidden' && matches.length > 0 ? (
          groups.map(({ id, label, matches: groupMatches }) => groupMatches.length > 0 && (
            <section className="glossaryInspectorGroup" key={id}>
              {label && <h3>{t(label)}</h3>}
              <div className="glossaryInspectorCards">
                {groupMatches.map(({ article, match }) => {
                  const linked = linkedIds.has(article.id)
                  return (
                    <article key={article.id}>
                      <button type="button" className="glossaryInspectorOpen spaceButton" onClick={() => openArticle(article.id)}>
                        {article.thumbnailUrl
                          ? <PrivateImage src={`${API_BASE}${article.thumbnailUrl}`} alt="" loading="lazy" decoding="async" />
                          : <span className="glossaryInspectorThumbnailPlaceholder"><Icon name="notebook-light" /></span>}
                        <span>
                          <strong>{article.title}</strong>
                          <small>{categoryLabel(article.categoryId)} · {t('glossaryScan.mentions', { count: match.count, formatted: formatter.format(match.count) })}</small>
                        </span>
                      </button>
                      <GlossaryCardActions title={article.title} disabled={busy || highlightBusy}
                        highlight={{
                          active: activeHighlight?.articleId === article.id,
                          toggle: () => toggleHighlight(article.id),
                        }}
                        link={{ linked, toggle: () => void setLinked(article, !linked) }}
                        visibility={{ hidden: false, toggle: () => void update('PATCH', { articleId: article.id, hidden: true }) }} />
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
          <p className="glossaryScanStatus">{t(emptyMessage)}</p>
        )}
      </div>
    </div>
  )
}
