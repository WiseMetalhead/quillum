import { useState } from 'react'
import { API_BASE } from '../../api/client'
import { PrivateImage } from '../shared/PrivateImage'

export function ManuscriptIdentityAvatar({ name, avatarUrl }: { name: string; avatarUrl: string }) {
  const [failedUrl, setFailedUrl] = useState('')
  const initial = Array.from(name)[0]?.toLocaleUpperCase() || '?'

  return (
    <span className="manuscriptIdentityAvatar" aria-hidden="true">
      {initial}
      {avatarUrl && avatarUrl !== failedUrl && (
        <PrivateImage src={`${API_BASE}${avatarUrl}`} alt="" onError={() => setFailedUrl(avatarUrl)} />
      )}
    </span>
  )
}
