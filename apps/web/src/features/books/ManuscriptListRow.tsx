import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { API_BASE } from '../../api/client'
import { Icon } from '../../icons/Icon'
import { ContextActionMenuButton } from '../shared/ContextActionMenu'
import type { LibraryAction } from '../shared/MobileLibraryActionSheet'
import { PrivateImage } from '../shared/PrivateImage'
import { ManuscriptStatusChip } from './ManuscriptStatusChip'
import type { AvailableManuscript, LibraryItem } from './ManuscriptTypes'

const coverIcons = {
  oneshot: 'file-document-light',
  book: 'books-light',
  series: 'library-light',
} as const

export function ManuscriptListColumns({ kindLabel }: { kindLabel: string }) {
  const { t } = useTranslation()
  return (
    <div className="manuscriptListColumns" aria-hidden="true">
      <span>{t('manuscripts.title')}</span>
      <span>{kindLabel}</span>
      <span>{t('manuscripts.viewMode.status')}</span>
      <span>{t('manuscripts.viewMode.updated')}</span>
    </div>
  )
}

export function ManuscriptListRow({ item, kind, actions, onOpen, accessory }: {
  item: LibraryItem | AvailableManuscript
  kind: string
  actions: LibraryAction[]
  onOpen: () => void
  accessory?: ReactNode
}) {
  const { t, i18n } = useTranslation()
  const cover = item.coverThumbnailSmallUrl || item.coverThumbnailMediumUrl
  const date = new Intl.DateTimeFormat(i18n.resolvedLanguage, { dateStyle: 'medium' }).format(new Date(item.updatedAt))
  const synopsis = item.synopsis.trim()
  const bookCount = item.kind === 'series' ? t('manuscripts.bookCount', { count: item.bookCount }) : ''
  const summary = [bookCount, synopsis].filter(Boolean).join(' · ') || t('manuscripts.noSynopsis')

  return (
    <article className="manuscriptCompactRow">
      <ContextActionMenuButton
        menuTitle={item.title}
        actions={actions}
        className="manuscriptCompactRowOpen booksButton"
        onClick={onOpen}
      >
        <span className="manuscriptCompactIdentity">
          <span className="manuscriptCompactCover">
            {cover ? (
              <PrivateImage src={`${API_BASE}${cover}?v=${item.coverVersion}`} alt="" loading="lazy" decoding="async" draggable={false} />
            ) : <Icon name={coverIcons[item.kind]} />}
          </span>
          <span className="manuscriptCompactText">
            <strong>{item.title}</strong>
            <span>{summary}</span>
          </span>
        </span>
        <span className="manuscriptCompactMeta">
          <span className="manuscriptCompactKind">{kind}</span>
          <span className="manuscriptCompactStatus" data-empty={item.kind === 'series' || undefined}>
            {item.kind === 'series' ? <span aria-hidden="true">—</span> : <ManuscriptStatusChip status={item.status} />}
          </span>
          <time dateTime={item.updatedAt}>
            <span className="srOnly">{t('manuscripts.updated', { date })}</span>
            <span aria-hidden="true">{date}</span>
          </time>
        </span>
      </ContextActionMenuButton>
      {accessory}
    </article>
  )
}
