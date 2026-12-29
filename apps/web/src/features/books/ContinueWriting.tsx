import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { API_BASE, apiRequest } from '../../api/client'
import { Icon } from '../../icons/Icon'
import { PrivateImage } from '../shared/PrivateImage'
import type { ContinueWritingWork } from './ManuscriptTypes'
import './ContinueWriting.css'

export function ContinueWriting({ onOpen }: {
  onOpen: (manuscriptId: string, itemId: string | null) => void
}) {
  const { t, i18n } = useTranslation()
  const [work, setWork] = useState<ContinueWritingWork | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    void apiRequest<{ work: ContinueWritingWork | null }>('/api/manuscripts/continue-work/', { signal: controller.signal })
      .then(({ work }) => {
        if (!controller.signal.aborted) setWork(work)
      })
      .catch(() => undefined)
    return () => controller.abort()
  }, [])

  if (!work) return null

  const date = new Date(work.savedAt)
  const locale = i18n.resolvedLanguage
  const savedLabel = date.toDateString() === new Date().toDateString()
    ? t('manuscripts.continueWriting.savedToday', {
        time: new Intl.DateTimeFormat(locale, { timeStyle: 'short' }).format(date),
      })
    : t('manuscripts.continueWriting.savedAt', {
        date: new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(date),
      })

  return (
    <section className="continueWriting" aria-labelledby="continue-writing-heading">
      <div className="continueWritingCover">
        {work.coverThumbnailSmallUrl ? (
          <PrivateImage
            src={`${API_BASE}${work.coverThumbnailSmallUrl}?v=${work.coverVersion}`}
            alt=""
            decoding="async"
            draggable={false}
          />
        ) : <Icon name={work.kind === 'book' ? 'books-light' : 'file-document-light'} />}
      </div>
      <div className="continueWritingText">
        <h2 id="continue-writing-heading">{t('manuscripts.continueWriting.title')}</h2>
        <strong>{work.title}</strong>
        <time dateTime={work.savedAt}>{savedLabel}</time>
      </div>
      <button
        type="button"
        className="continueWritingOpen booksButton"
        onClick={() => onOpen(work.manuscriptId, work.itemId)}
      >
        {t('manuscripts.continueWriting.openEditor')}
        <Icon name="arrow-right-1" />
      </button>
    </section>
  )
}
