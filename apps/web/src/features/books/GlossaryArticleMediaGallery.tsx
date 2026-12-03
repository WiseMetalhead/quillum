import { type ReactNode, useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { API_BASE, apiRequest } from '../../api/client'
import { PrivateImage } from '../shared/PrivateImage'
import { TadpoleLoadingState } from '../shared/TadpoleLoadingState'
import { GlossaryImageLightbox } from './GlossaryImageLightbox'
import type { GlossaryArticle, GlossaryAsset } from './GlossaryTypes'
import { useGlossaryAttributeOnline } from './useGlossaryAttributeEnvironment'
import './GlossaryArticleMediaGallery.css'

type Props = {
  article: GlossaryArticle
  manuscriptId: string
  active: boolean
}

export function GlossaryArticleMediaGallery({ article, manuscriptId, active }: Props) {
  const { t } = useTranslation()
  const online = useGlossaryAttributeOnline()
  const [selected, setSelected] = useState<GlossaryAsset | null>(null)
  const [result, setResult] = useState<{ key: string; assets: GlossaryAsset[] | null } | null>(null)
  const [attempt, setAttempt] = useState(0)
  const key = JSON.stringify([article.id, article.saveGeneration, article.thumbnailUrl, article.coverUrl, attempt])
  const loaded = result?.key === key
  const assets = loaded ? result.assets : null
  const closeLightbox = useCallback(() => setSelected(null), [])

  useEffect(() => {
    if (!active || !online || loaded) return
    const request = new AbortController()
    void apiRequest<{ assets: GlossaryAsset[] }>(
      `/api/manuscripts/${manuscriptId}/glossary/articles/${article.id}/assets/`,
      { signal: request.signal },
    ).then((payload) => {
      if (!request.signal.aborted) setResult({ key, assets: payload.assets })
    }).catch(() => {
      if (!request.signal.aborted) setResult({ key, assets: null })
    })
    return () => request.abort()
  }, [active, article.id, key, loaded, manuscriptId, online])

  let gallery: ReactNode = null
  if (!online) {
    gallery = <p className="glossaryAttributeEmpty" role="status">{t('glossary.mediaOffline')}</p>
  } else if (!loaded) {
    if (active) gallery = <TadpoleLoadingState label={t('glossary.mediaLoading')} />
  } else if (!assets) {
    gallery = (
      <div className="glossaryArticleMediaState">
        <p className="glossaryAttributeEmpty" role="status">{t('glossary.mediaLoadFailed')}</p>
        <button type="button" className="spaceButton glossaryAttributeAction" onClick={() => setAttempt((value) => value + 1)}>
          {t('glossary.attributes.retry')}
        </button>
      </div>
    )
  } else if (!assets.length) {
    gallery = <p className="glossaryAttributeEmpty">{t('glossary.noMedia')}</p>
  } else {
    gallery = (
      <ul className="glossaryArticleMediaStrip" aria-label={t('glossary.mediaItems')}>
        {assets.map((asset, index) => (
          <li key={asset.id}>
            <button type="button" className="spaceButton glossaryArticleMediaTile" aria-haspopup="dialog"
              aria-label={t('glossary.openMediaItem', { type: t(`glossary.mediaTypes.${asset.kind}`), number: index + 1 })}
              onClick={() => setSelected(asset)}>
              <PrivateImage src={`${API_BASE}${asset.mediumUrl}`} alt="" loading="lazy" decoding="async" />
            </button>
          </li>
        ))}
      </ul>
    )
  }

  return (
    <>
      {gallery}
      {selected && <GlossaryImageLightbox
        image={{ assetId: selected.id, alt: selected.alt, caption: selected.caption }}
        mobileTitle={t(`glossary.mediaTypes.${selected.kind}`)}
        manuscriptId={manuscriptId} onClose={closeLightbox} />}
    </>
  )
}
