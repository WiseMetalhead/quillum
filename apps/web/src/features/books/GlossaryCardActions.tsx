import { useEffect, useId, useRef, useState } from 'react'
import type { CSSProperties, KeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { Icon } from '../../icons/Icon'

type Props = {
  title: string
  highlight?: { active: boolean; toggle: () => void }
  link?: { linked: boolean; toggle: () => void }
  visibility?: { hidden: boolean; toggle: () => void }
  disabled?: boolean
}

export function GlossaryCardActions({ title, highlight, link, visibility, disabled }: Props) {
  const { t } = useTranslation()
  const menuId = useId()
  const triggerRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const [position, setPosition] = useState<CSSProperties | null>(null)
  const label = t('glossaryInspector.actionsFor', { title })

  useEffect(() => {
    if (!position) return
    const menu = menuRef.current
    menu?.querySelector<HTMLButtonElement>('[role="menuitem"]')?.focus({ preventScroll: true })
    function close() { setPosition(null) }
    function closeOutside(event: PointerEvent) {
      if (!(event.target instanceof Node)) return
      if (!menu?.contains(event.target) && !triggerRef.current?.contains(event.target)) close()
    }
    function closeOnScroll(event: Event) {
      if (!(event.target instanceof Node) || !menu?.contains(event.target)) close()
    }
    document.addEventListener('pointerdown', closeOutside)
    window.addEventListener('scroll', closeOnScroll, true)
    window.addEventListener('resize', close)
    return () => {
      document.removeEventListener('pointerdown', closeOutside)
      window.removeEventListener('scroll', closeOnScroll, true)
      window.removeEventListener('resize', close)
    }
  }, [position])

  function toggleMenu(trigger: HTMLButtonElement) {
    if (position) {
      setPosition(null)
      return
    }
    const rect = trigger.getBoundingClientRect()
    const width = Math.min(232, window.innerWidth - 16)
    const left = Math.max(8, Math.min(rect.right - width, window.innerWidth - width - 8))
    const menuHeight = 12 + [highlight, link, visibility].filter(Boolean).length * 40
    const placeAbove = window.innerHeight - rect.bottom < menuHeight && rect.top > menuHeight
    setPosition(placeAbove
      ? { width, left, bottom: window.innerHeight - rect.top + 4 }
      : { width, left, top: rect.bottom + 4 })
  }

  function closeAndFocusTrigger() {
    setPosition(null)
    triggerRef.current?.focus({ preventScroll: true })
  }

  function handleMenuKey(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape' || event.key === 'Tab') {
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
      }
      closeAndFocusTrigger()
      return
    }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
    const items = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="menuitem"]'))
    const current = items.indexOf(document.activeElement as HTMLButtonElement)
    const offset = event.key === 'ArrowDown' ? 1 : -1
    event.preventDefault()
    items[(current + offset + items.length) % items.length]?.focus()
  }

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className="glossaryCardActionsTrigger spaceButton"
        aria-label={label}
        title={label}
        aria-haspopup="menu"
        aria-expanded={!!position}
        aria-controls={position ? menuId : undefined}
        disabled={disabled}
        onClick={(event) => toggleMenu(event.currentTarget)}
      >
        <Icon name="menu-dots-light" />
      </button>
      {position && createPortal(
        <div
          id={menuId}
          ref={menuRef}
          className="glossaryCardActionsMenu"
          role="menu"
          aria-label={label}
          style={position}
          onKeyDown={handleMenuKey}
        >
          {highlight && (
            <button type="button" className="spaceButton" role="menuitem" tabIndex={-1}
              onClick={() => { closeAndFocusTrigger(); highlight.toggle() }}>
              <Icon name={highlight.active ? 'close-light' : 'eye-scan-light'} />
              {t(highlight.active ? 'glossaryScan.clearHighlight' : 'glossaryScan.showHighlight')}
            </button>
          )}
          {link && (
            <button type="button" className="spaceButton" role="menuitem" tabIndex={-1}
              onClick={() => { closeAndFocusTrigger(); link.toggle() }}>
              <Icon name={link.linked ? 'check-circle-1-light' : 'link-minimalistic-light'} />
              {t(link.linked ? 'glossaryInspector.unlink' : 'glossaryInspector.link')}
            </button>
          )}
          {visibility && (
            <button type="button" className="spaceButton" role="menuitem" tabIndex={-1}
              onClick={() => { closeAndFocusTrigger(); visibility.toggle() }}>
              <Icon name={visibility.hidden ? 'do-undo' : 'close-light'} />
              {t(visibility.hidden ? 'glossaryScan.restore' : 'glossaryScan.hide')}
            </button>
          )}
        </div>,
        document.body,
      )}
    </>
  )
}
