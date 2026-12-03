import { type RefObject, useEffect, useEffectEvent, useId, useRef } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { API_BASE } from '../../api/client'
import { Icon } from '../../icons/Icon'
import { PrivateImage } from '../shared/PrivateImage'
import { useMobileDialogTransition } from '../shared/useMobileDialogTransition'
import { useMobileViewport } from '../shared/useMobileViewport'
import './GlossaryImageLightbox.css'

export type GlossaryLightboxImage = {
  assetId: string
  alt: string
  caption: string
}

type Props = {
  image: GlossaryLightboxImage
  manuscriptId: string
  onClose: () => void
  mobileTitle?: string
}

type ViewerProps = {
  image: GlossaryLightboxImage
  src: string
  onClose: () => void
}

function useImageViewerFocus(
  closeRef: RefObject<HTMLButtonElement | null>,
  onClose: () => void,
  focusOnMount: boolean,
) {
  const closeOnEscape = useEffectEvent(onClose)
  useEffect(() => {
    const previousFocus = document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    if (focusOnMount) closeRef.current?.focus({ preventScroll: true })

    function handleKeyboard(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        closeOnEscape()
      } else if (event.key === 'Tab') {
        event.preventDefault()
        closeRef.current?.focus({ preventScroll: true })
      }
    }
    document.addEventListener('keydown', handleKeyboard)
    return () => {
      document.removeEventListener('keydown', handleKeyboard)
      document.body.style.overflow = previousOverflow
      previousFocus?.focus({ preventScroll: true })
    }
  }, [closeRef, focusOnMount])
}

export function GlossaryImageLightbox({ image, manuscriptId, onClose, mobileTitle }: Props) {
  const mobile = useMobileViewport()
  const src = `${API_BASE}/api/manuscripts/${manuscriptId}/glossary/assets/${image.assetId}/large/`
  return mobile && mobileTitle ? (
    <GlossaryPhoneImageViewer image={image} src={src} onClose={onClose} title={mobileTitle} />
  ) : (
    <GlossaryImageOverlay image={image} src={src} onClose={onClose} />
  )
}

function GlossaryImageOverlay({ image, src, onClose }: ViewerProps) {
  const { t } = useTranslation()
  const closeRef = useRef<HTMLButtonElement>(null)
  useImageViewerFocus(closeRef, onClose, true)

  return createPortal(
    <div
      className="glossaryLightboxBackdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <section
        className="glossaryLightbox"
        role="dialog"
        aria-modal="true"
        aria-label={t('glossary.imageLightbox')}
      >
        <button
          ref={closeRef}
          type="button"
          className="glossaryLightboxClose spaceButton"
          aria-label={t('glossary.closeImageLightbox')}
          title={t('glossary.closeImageLightbox')}
          onClick={onClose}
        >
          <Icon name="close-square-light" />
        </button>
        <PrivateImage src={src} alt={image.alt} decoding="async" />
        {image.caption && <p>{image.caption}</p>}
      </section>
    </div>,
    document.body,
  )
}

function GlossaryPhoneImageViewer({ image, src, onClose, title }: ViewerProps & { title: string }) {
  const { t } = useTranslation()
  const titleId = useId()
  const backRef = useRef<HTMLButtonElement>(null)
  const { backdropStateClass, close, closing, setDialogRef } = useMobileDialogTransition({
    onClose,
    initialFocusRef: backRef,
  })
  useImageViewerFocus(backRef, close, false)

  return createPortal(
    <div className={`standardDialogBackdrop mobileFullViewBackdrop glossaryPhoneImageBackdrop ${backdropStateClass}`}
      role="presentation">
      <section className="standardActionDialog mobileFullView glossaryPhoneImageViewer" ref={setDialogRef}
        role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <header>
          <button ref={backRef} type="button" className="standardDialogMobileBack mobileDialogBack spaceButton"
            aria-label={t('common.back')} disabled={closing} onClick={close}>
            <Icon name="arrow-left-1" />
          </button>
          <div className="mobileDialogHeaderCopy">
            <h2 id={titleId}>{title}</h2>
          </div>
        </header>
        <figure className="glossaryPhoneImageContent">
          <PrivateImage src={src} alt={image.alt} decoding="async" />
          {image.caption && <figcaption>{image.caption}</figcaption>}
        </figure>
      </section>
    </div>,
    document.body,
  )
}
