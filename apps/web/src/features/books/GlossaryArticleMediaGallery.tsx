import { type ReactNode, useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { API_BASE, apiRequest } from '../../api/client'
import { Icon } from '../../icons/Icon'
import { PrivateImage } from '../shared/PrivateImage'
import { StorageImagePickerDialog } from '../shared/StorageImagePickerDialog'
import { TadpoleLoadingState } from '../shared/TadpoleLoadingState'
import { GlossaryImageLightbox } from './GlossaryImageLightbox'
import type { GlossaryArticle, GlossaryAsset } from './GlossaryTypes'
import { useGlossaryAttributeOnline } from './useGlossaryAttributeEnvironment'
import './GlossaryArticleMediaGallery.css'

type Props = {
  article: GlossaryArticle
  manuscriptId: string
  active: boolean
  editing: boolean
  onError: (message: string) => void
}

type GalleryImage = GlossaryAsset & { attachmentId: string | null }

export function GlossaryArticleMediaGallery({ article, manuscriptId, active, editing, onError }: Props) {
  const { t } = useTranslation()
  const online = useGlossaryAttributeOnline()
  const [selected, setSelected] = useState<GlossaryAsset | null>(null)
  const [result, setResult] = useState<{ key: string; assets: GalleryImage[] | null } | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [pickerOpen, setPickerOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const basePath = `/api/manuscripts/${manuscriptId}/glossary`
  const key = JSON.stringify([article.id, article.saveGeneration, article.thumbnailUrl, article.coverUrl, attempt])
  const loaded = result?.key === key
  const assets = loaded ? result.assets : null
  const closeLightbox = useCallback(() => setSelected(null), [])

  useEffect(() => {
    if (!active || !online || loaded) return
    const request = new AbortController()
    void apiRequest<{ assets: GalleryImage[] }>(
      `${basePath}/articles/${article.id}/assets/`,
      { signal: request.signal },
    ).then((payload) => {
      if (!request.signal.aborted) setResult({ key, assets: payload.assets })
    }).catch(() => {
      if (!request.signal.aborted) setResult({ key, assets: null })
    })
    return () => request.abort()
  }, [active, article.id, basePath, key, loaded, online])

  async function changeAttachment(action: 'attach' | 'detach', id: string) {
    if (!editing || !online || saving) return
    setSaving(true)
    onError('')
    try {
      if (action === 'attach') {
        await apiRequest(`${basePath}/articles/${article.id}/attachments/`, {
          method: 'POST', body: JSON.stringify({ mediaId: id }),
        })
      } else {
        await apiRequest(`${basePath}/assets/${id}/`, { method: 'DELETE' })
      }
      setAttempt((value) => value + 1)
    } catch (error) {
      onError(error instanceof Error ? error.message : t('glossary.mediaAttachmentFailed'))
    } finally {
      setSaving(false)
    }
  }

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
  } else if (!editing && !assets.length) {
    gallery = <p className="glossaryAttributeEmpty">{t('glossary.noMedia')}</p>
  } else {
    gallery = (
      <ul className="glossaryArticleMediaStrip" aria-label={t('glossary.mediaItems')} aria-busy={saving}>
        {editing && (
          <li>
            <button type="button" className="spaceButton glossaryArticleMediaTile glossaryArticleMediaAdd"
              aria-haspopup="dialog" disabled={saving} onClick={() => setPickerOpen(true)}>
              <Icon name="add-square-light" />
              {t('glossary.addMediaImage')}
            </button>
          </li>
        )}
        {assets.map((asset, index) => (
          <li key={asset.id}>
            <button type="button" className="spaceButton glossaryArticleMediaTile" aria-haspopup="dialog"
              aria-label={t('glossary.openMediaItem', { type: t(`glossary.mediaTypes.${asset.kind}`), number: index + 1 })}
              onClick={() => setSelected(asset)}>
              <PrivateImage src={`${API_BASE}${asset.mediumUrl}`} alt="" loading="lazy" decoding="async" />
            </button>
            {editing && asset.attachmentId && (
              <button type="button" className="spaceButton glossaryArticleMediaDetach"
                aria-label={t('glossary.detachMediaImage')} title={t('glossary.detachMediaImage')}
                disabled={saving} onClick={() => asset.attachmentId && void changeAttachment('detach', asset.attachmentId)}>
                <Icon name="close-light" />
              </button>
            )}
            <span className="glossaryArticleMediaSource">{t(`glossary.mediaSources.${asset.kind}`)}</span>
          </li>
        ))}
      </ul>
    )
  }

  return (
    <>
      {gallery}
      <StorageImagePickerDialog open={active && editing && pickerOpen} onClose={() => setPickerOpen(false)}
        onSelect={(item) => {
          setPickerOpen(false)
          void changeAttachment('attach', item.id.slice('media:'.length))
        }} />
      {selected && <GlossaryImageLightbox
        image={{ assetId: selected.id, alt: selected.alt, caption: selected.caption }}
        mobileTitle={t(`glossary.mediaTypes.${selected.kind}`)}
        manuscriptId={manuscriptId} onClose={closeLightbox} />}
    </>
  )
}
