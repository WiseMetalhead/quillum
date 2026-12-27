import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ApiError, apiRequest } from '../../api/client'
import { Icon } from '../../icons/Icon'
import { ActionDialog } from '../shared/ActionDialog'
import { MobileSettingsSheet } from '../shared/MobileSettingsSheet'
import { TadpoleLoadingState } from '../shared/TadpoleLoadingState'
import type { GlossaryArticleSummary } from './GlossaryTypes'
import './GlossaryInspectorPanel.css'
import './GlossaryMentionPicker.css'

type Props = {
  manuscriptId: string
  mobile: boolean
  onSelect: (articleId: string) => Promise<void>
  onClose: () => void
}

type ArticlePage = { items: GlossaryArticleSummary[]; pageSize: number; total: number }

export function GlossaryMentionPicker({ manuscriptId, mobile, onSelect, onClose }: Props) {
  const { t } = useTranslation()
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(1)
  const [retry, setRetry] = useState(0)
  const [result, setResult] = useState<{ page: number; articles: GlossaryArticleSummary[]; more: boolean } | null>(null)
  const [loadError, setLoadError] = useState(false)
  const [saveError, setSaveError] = useState('')
  const [busy, setBusy] = useState(false)
  const submitting = useRef(false)

  useEffect(() => {
    const request = new AbortController()
    const params = new URLSearchParams({ page: String(page), pageSize: '40', search: query.trim(), sort: 'az' })
    const timer = window.setTimeout(async () => {
      try {
        const { items, pageSize, total } = await apiRequest<ArticlePage>(
          `/api/manuscripts/${manuscriptId}/glossary/articles/?${params}`,
          { signal: request.signal },
        )
        if (request.signal.aborted) return
        setResult((current) => ({
          page,
          articles: page === 1 ? items : [...(current?.articles ?? []), ...items],
          more: page * pageSize < total,
        }))
      } catch {
        if (!request.signal.aborted) setLoadError(true)
      }
    }, page === 1 ? 180 : 0)
    return () => {
      window.clearTimeout(timer)
      request.abort()
    }
  }, [manuscriptId, page, query, retry])

  async function choose(articleId: string, close: () => void) {
    if (submitting.current) return
    submitting.current = true
    setBusy(true)
    setSaveError('')
    try {
      await onSelect(articleId)
      close()
    } catch (error) {
      setSaveError(error instanceof ApiError
        ? t(`errors.${error.code}`, { defaultValue: t('glossaryInspector.updateFailed') })
        : error instanceof Error ? error.message : t('glossaryInspector.updateFailed'))
    } finally {
      submitting.current = false
      setBusy(false)
    }
  }

  const title = t('glossaryInspector.linkSelection')
  const searchLabel = t('glossary.searchArticle')
  function content(close: () => void) {
    return (
      <div className="glossaryMentionPicker">
        <label className="glossaryInspectorSearch">
          <Icon name="magnifer-outline" />
          <input type="search" autoFocus={!mobile} aria-label={searchLabel} placeholder={searchLabel}
            value={query} disabled={busy} onChange={(event) => {
              setQuery(event.target.value)
              setPage(1)
              setResult(null)
              setLoadError(false)
              setSaveError('')
            }} />
        </label>
        {saveError && <p className="glossaryMentionPickerNotice" role="alert">{saveError}</p>}
        <div className="glossaryMentionPickerResults" aria-busy={busy || (!loadError && result?.page !== page)}>
          {result?.articles.map((article) => (
            <button type="button" className="spaceButton glossaryMentionPickerArticle"
              key={article.id} disabled={busy} onClick={() => void choose(article.id, close)}>
              <strong>{article.title}</strong>
              {article.synopsis && <small>{article.synopsis}</small>}
            </button>
          ))}
          {loadError ? (
            <div className="glossaryMentionPickerNotice" role="alert">
              <p>{t('glossaryInspector.loadFailed')}</p>
              <button type="button" className="spaceButton compactDialogSecondaryAction"
                onClick={() => { setLoadError(false); setRetry((value) => value + 1) }}>
                {t('common.retry')}
              </button>
            </div>
          ) : result?.page !== page ? (
            <TadpoleLoadingState label={t('glossaryInspector.loading')} />
          ) : result.articles.length === 0 ? (
            <p className="glossaryMentionPickerNotice">{t('glossaryInspector.noArticles')}</p>
          ) : result.more && (
            <button type="button" className="spaceButton compactDialogSecondaryAction glossaryMentionPickerMore" disabled={busy}
              onClick={() => setPage((value) => value + 1)}>
              {t('glossaryInspector.loadMore')}
            </button>
          )}
        </div>
        {mobile && <button type="button" className="spaceButton compactDialogSecondaryAction glossaryMentionPickerCancel"
          disabled={busy} onClick={close}>
          {t('common.cancel')}
        </button>}
      </div>
    )
  }

  if (mobile) {
    return (
      <MobileSettingsSheet title={title} busy={busy} initialFocus="dialog" onClose={onClose}>
        {content}
      </MobileSettingsSheet>
    )
  }
  return (
    <ActionDialog variant="compact" title={title} closeLabel={t('common.close')} busy={busy} onClose={onClose}>
      {content(onClose)}
    </ActionDialog>
  )
}
