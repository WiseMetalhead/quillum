import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Icon } from '../../icons/Icon'
import { isActiveReviewShare, loadReviewShares } from './reviewShares'
import './ManuscriptAccessBadges.css'

type BadgeIcon = 'users-light' | 'eye-light' | 'chat-line-light'

function AccessBadge({ count, label, icon }: { count: number; label: string; icon: BadgeIcon }) {
  const { i18n } = useTranslation()
  if (count === 0) return null

  const formatCount = new Intl.NumberFormat(i18n.resolvedLanguage)
  const description = `${label}: ${formatCount.format(count)}`
  return (
    <span className="manuscriptAccessBadge" title={description}>
      <span className="srOnly">{description}</span>
      <Icon name={icon} />
      <span aria-hidden="true">{count > 99 ? `${formatCount.format(99)}+` : formatCount.format(count)}</span>
    </span>
  )
}

export function EditorialAccessBadge({ count }: { count: number }) {
  const { t } = useTranslation()
  if (count === 0) return null

  return (
    <span className="manuscriptAccessBadges">
      <AccessBadge count={count} label={t('editorAccess.grantedTitle')} icon="users-light" />
    </span>
  )
}

export function ReviewShareBadges({ manuscriptId }: { manuscriptId: string }) {
  const { t } = useTranslation()
  const [counts, setCounts] = useState<{ view: number; comment: number } | null>(null)

  useEffect(() => {
    const request = new AbortController()
    void loadReviewShares(manuscriptId, request.signal).then((shares) => {
      if (request.signal.aborted) return
      const now = Date.now()
      const next = { view: 0, comment: 0 }
      for (const share of shares) {
        if (isActiveReviewShare(share, now)) next[share.accessLevel] += 1
      }
      setCounts(next)
    }).catch(() => {
      // The action stays available even if its counts could not be loaded.
    })
    return () => request.abort()
  }, [manuscriptId])

  if (!counts || (!counts.view && !counts.comment)) return null

  return (
    <span className="manuscriptAccessBadges" aria-live="polite">
      <AccessBadge count={counts.view} label={t('reviewShare.viewOnly')} icon="eye-light" />
      <AccessBadge count={counts.comment} label={t('reviewShare.viewComments')} icon="chat-line-light" />
    </span>
  )
}
