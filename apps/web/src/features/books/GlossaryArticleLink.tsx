import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { API_BASE } from '../../api/client'
import { Icon } from '../../icons/Icon'
import { PrivateImage } from '../shared/PrivateImage'
import type { GlossaryArticleSummary } from './GlossaryTypes'
import './GlossaryArticleLink.css'

const DESKTOP_HOVER = '(min-width: 521px) and (hover: hover) and (pointer: fine)'
const VIEWPORT_MARGIN = 8

type Props = {
  title: string
  article?: GlossaryArticleSummary
  disabled?: boolean
  onOpen: () => void
}

export function GlossaryArticleLink({ title, article, disabled, onOpen }: Props) {
  const previewId = useId()
  const linkRef = useRef<HTMLButtonElement>(null)
  const cardRef = useRef<HTMLDivElement>(null)
  const showTimer = useRef<number | undefined>(undefined)
  const hideTimer = useRef<number | undefined>(undefined)
  const [shown, setShown] = useState(false)
  const visible = shown && !disabled

  const clearTimers = useCallback(() => {
    window.clearTimeout(showTimer.current)
    window.clearTimeout(hideTimer.current)
  }, [])

  const close = useCallback(() => {
    clearTimers()
    setShown(false)
  }, [clearTimers])

  useEffect(() => clearTimers, [clearTimers])

  useLayoutEffect(() => {
    const link = linkRef.current
    const card = cardRef.current
    if (!visible || !link || !card) return
    const anchor = link.getBoundingClientRect()
    const { width, height } = card.getBoundingClientRect()
    const below = anchor.bottom + VIEWPORT_MARGIN
    const above = anchor.top - height - VIEWPORT_MARGIN
    const left = Math.max(VIEWPORT_MARGIN, Math.min(anchor.left, window.innerWidth - width - VIEWPORT_MARGIN))
    const top = below + height > window.innerHeight - VIEWPORT_MARGIN && above >= VIEWPORT_MARGIN
      ? above
      : Math.max(VIEWPORT_MARGIN, Math.min(below, window.innerHeight - height - VIEWPORT_MARGIN))
    card.style.left = left + 'px'
    card.style.top = top + 'px'
  }, [article, title, visible])

  useEffect(() => {
    if (!visible) return
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') close()
    }
    function onPointerDown(event: PointerEvent) {
      if (!cardRef.current?.contains(event.target as Node)) close()
    }
    document.addEventListener('keydown', onKeyDown)
    document.addEventListener('pointerdown', onPointerDown)
    window.addEventListener('scroll', close, true)
    window.addEventListener('resize', close)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      document.removeEventListener('pointerdown', onPointerDown)
      window.removeEventListener('scroll', close, true)
      window.removeEventListener('resize', close)
    }
  }, [close, visible])

  function show() {
    if (disabled || !window.matchMedia(DESKTOP_HOVER).matches) return
    clearTimers()
    showTimer.current = window.setTimeout(() => setShown(true), 220)
  }

  function hide() {
    clearTimers()
    hideTimer.current = window.setTimeout(() => setShown(false), 160)
  }

  return (
    <>
      <button ref={linkRef} type="button" className="spaceButton glossaryArticleLink"
        disabled={disabled} aria-describedby={visible ? previewId : undefined}
        onPointerEnter={(event) => { if (event.pointerType === 'mouse') show() }}
        onPointerLeave={hide}
        onFocus={(event) => { if (event.currentTarget.matches(':focus-visible')) show() }}
        onBlur={close}
        onClick={() => { close(); onOpen() }}>
        {title}
      </button>
      {visible && createPortal(
        <div ref={cardRef} id={previewId} role="tooltip" className="glossaryArticleLinkPreview"
          onPointerEnter={clearTimers} onPointerLeave={hide}>
          <div className="glossaryArticleLinkThumbnail" aria-hidden="true">
            <Icon name="notebook-light" />
            {article?.thumbnailUrl && (
              <PrivateImage src={API_BASE + article.thumbnailUrl} alt="" decoding="async"
                onError={(event) => { event.currentTarget.hidden = true }} />
            )}
          </div>
          <div className="glossaryArticleLinkCopy">
            <strong>{title}</strong>
            {article?.synopsis && <p>{article.synopsis}</p>}
          </div>
        </div>,
        document.body,
      )}
    </>
  )
}
