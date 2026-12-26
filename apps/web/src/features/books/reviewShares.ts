import { apiRequest } from '../../api/client'

export type ReviewShare = {
  id: string
  accessLevel: 'view' | 'comment'
  scopeType: 'oneshot' | 'document' | 'folder'
  authorDisplay: 'account' | 'pen_name'
  itemId: string | null
  itemTitle: string
  hasPassword: boolean
  expiresAt: string | null
  revokedAt: string | null
  createdAt: string
  lastUsedAt: string | null
  urlToken?: string
}

export async function loadReviewShares(manuscriptId: string, signal: AbortSignal) {
  const { items } = await apiRequest<{ items: ReviewShare[] }>(
    `/api/manuscripts/${manuscriptId}/review-shares/`,
    { signal },
  )
  return items
}

export function isActiveReviewShare(share: ReviewShare, now: number) {
  return share.revokedAt === null && (share.expiresAt === null || Date.parse(share.expiresAt) > now)
}
