import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'

import { apiRequest } from '../../api/client'
import { Icon } from '../../icons/Icon'
import { TadpoleLoadingState } from '../shared/TadpoleLoadingState'
import { ManuscriptIdentityAvatar } from './ManuscriptIdentityAvatar'
import type { ManuscriptEditorGrantState } from './ManuscriptTypes'

type Props = {
  manuscriptId: string
  count: number
  onCountChange: (manuscriptId: string, count: number) => void
}

export function ManuscriptEditorBadge({ manuscriptId, count, onCountChange }: Props) {
  const { t, i18n } = useTranslation()
  const panelId = useId()
  const trigger = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const closeTimer = useRef<number | null>(null)
  const pinned = useRef(false)
  const [open, setOpen] = useState(false)
  const [request, setRequest] = useState<ManuscriptEditorGrantState | 'failed' | null>(null)
  const formatCount = new Intl.NumberFormat(i18n.resolvedLanguage)
  const label = t('editorAccess.grantedTitle')

  const cancelClose = useCallback(() => {
    if (closeTimer.current !== null) window.clearTimeout(closeTimer.current)
    closeTimer.current = null
  }, [])

  const close = useCallback(() => {
    cancelClose()
    pinned.current = false
    setOpen(false)
    setRequest(null)
  }, [cancelClose])

  useEffect(() => cancelClose, [cancelClose])

  useEffect(() => {
    if (!open) return
    const controller = new AbortController()

    function dismissOutside(event: PointerEvent) {
      const target = event.target as Node
      if (!trigger.current?.contains(target) && !panel.current?.contains(target)) close()
    }

    function dismissOnEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') close()
    }

    function dismissOnScroll(event: Event) {
      if (!(event.target instanceof Node) || !panel.current?.contains(event.target)) close()
    }

    document.addEventListener('pointerdown', dismissOutside)
    document.addEventListener('keydown', dismissOnEscape)
    document.addEventListener('scroll', dismissOnScroll, true)
    void apiRequest<ManuscriptEditorGrantState>(`/api/manuscripts/${manuscriptId}/editor-grants/`, {
      signal: controller.signal,
    }).then((next) => {
      if (controller.signal.aborted) return
      setRequest(next)
      onCountChange(manuscriptId, next.grants.length)
    }).catch(() => {
      if (!controller.signal.aborted) setRequest('failed')
    })

    return () => {
      controller.abort()
      document.removeEventListener('pointerdown', dismissOutside)
      document.removeEventListener('keydown', dismissOnEscape)
      document.removeEventListener('scroll', dismissOnScroll, true)
    }
  }, [close, manuscriptId, onCountChange, open])

  useLayoutEffect(() => {
    const button = trigger.current
    const popover = panel.current
    if (!open || !button || !popover) return

    function positionPopover() {
      if (!button || !popover) return
      const gap = 8
      const anchor = button.getBoundingClientRect()
      const { width, height } = popover.getBoundingClientRect()
      const left = Math.max(gap, Math.min(anchor.right - width, window.innerWidth - width - gap))
      const below = anchor.bottom + gap
      const above = anchor.top - height - gap
      const top = below + height > window.innerHeight - gap && above >= gap
        ? above
        : Math.max(gap, Math.min(below, window.innerHeight - height - gap))
      popover.style.left = `${left}px`
      popover.style.top = `${top}px`
    }

    positionPopover()
    const observer = new ResizeObserver(positionPopover)
    observer.observe(popover)
    window.addEventListener('resize', positionPopover)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', positionPopover)
    }
  }, [open])

  function showOnHover(event: ReactPointerEvent) {
    if (event.pointerType !== 'mouse') return
    cancelClose()
    setOpen(true)
  }

  function closeAfterHover(event: ReactPointerEvent) {
    if (event.pointerType !== 'mouse' || pinned.current || trigger.current?.matches(':focus-visible')) return
    cancelClose()
    closeTimer.current = window.setTimeout(close, 150)
  }

  return (
    <>
      <button
        type="button"
        ref={trigger}
        className="manuscriptCardMenuButton manuscriptEditorBadge booksButton"
        aria-label={`${label}: ${formatCount.format(count)}`}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onPointerEnter={showOnHover}
        onPointerLeave={closeAfterHover}
        onFocus={(event) => {
          if (event.currentTarget.matches(':focus-visible')) setOpen(true)
        }}
        onBlur={close}
        onClick={() => {
          cancelClose()
          if (pinned.current) {
            close()
          } else {
            pinned.current = true
            setOpen(true)
          }
        }}
      >
        <span className="manuscriptEditorBadgeContent" aria-hidden="true">
          <Icon name="pen-light" />
          <span>{count > 99 ? '99+' : formatCount.format(count)}</span>
        </span>
      </button>
      {open && createPortal(
        <div
          id={panelId}
          ref={panel}
          className="manuscriptEditorBadgePopover"
          role="region"
          aria-label={label}
          aria-live="polite"
          onPointerEnter={showOnHover}
          onPointerLeave={closeAfterHover}
        >
          <strong>{label}</strong>
          {request === null ? (
            <TadpoleLoadingState className="manuscriptEditorBadgeLoading" label={t('editorAccess.loading')} />
          ) : request === 'failed' ? (
            <p>{t('editorAccess.loadFailed')}</p>
          ) : request.grants.length === 0 ? (
            <p>{t('editorAccess.noGrants')}</p>
          ) : (
            <ul>
              {request.grants.map(({ id, editor }) => {
                const name = editor.displayName.trim() || editor.username
                return (
                  <li key={id}>
                    <ManuscriptIdentityAvatar name={name} avatarUrl={editor.avatarUrl} />
                    <span>{name}</span>
                  </li>
                )
              })}
            </ul>
          )}
        </div>,
        document.body,
      )}
    </>
  )
}
