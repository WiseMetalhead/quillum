import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { Icon } from '../../icons/Icon'

const VIEWPORT_MARGIN = 8
const TRIGGER_GAP = 4

export function BoardsTabMenu({ boardName, onRename, onDelete }: {
  boardName: string
  onRename: () => void
  onDelete: () => void
}) {
  const { t } = useTranslation()
  const menuId = useId()
  const triggerRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  const label = t('boards.actionsForBoard', { name: boardName })

  useLayoutEffect(() => {
    const trigger = triggerRef.current
    const menu = menuRef.current
    if (!open || !trigger || !menu) return

    const anchor = trigger.getBoundingClientRect()
    const { clientWidth, clientHeight } = document.documentElement
    const { offsetWidth, offsetHeight } = menu
    const left = Math.max(VIEWPORT_MARGIN, Math.min(
      anchor.right - offsetWidth,
      clientWidth - offsetWidth - VIEWPORT_MARGIN,
    ))
    const below = anchor.bottom + TRIGGER_GAP
    const above = anchor.top - offsetHeight - TRIGGER_GAP
    const top = below + offsetHeight <= clientHeight - VIEWPORT_MARGIN
      ? below
      : Math.max(VIEWPORT_MARGIN, above)
    menu.style.left = `${left}px`
    menu.style.top = `${top}px`
    menu.querySelector<HTMLButtonElement>('[role="menuitem"]')?.focus({ preventScroll: true })
  }, [open])

  useEffect(() => {
    if (!open) return

    function dismissOutside(event: PointerEvent) {
      if (!(event.target instanceof Node)) return
      if (triggerRef.current?.contains(event.target) || menuRef.current?.contains(event.target)) return
      setOpen(false)
    }

    function dismissOnViewportChange(event: Event) {
      const menu = menuRef.current
      if (event.target instanceof Node && menu?.contains(event.target)) return
      if (menu?.contains(document.activeElement)) triggerRef.current?.focus({ preventScroll: true })
      setOpen(false)
    }

    document.addEventListener('pointerdown', dismissOutside)
    window.addEventListener('scroll', dismissOnViewportChange, true)
    window.addEventListener('resize', dismissOnViewportChange)
    return () => {
      document.removeEventListener('pointerdown', dismissOutside)
      window.removeEventListener('scroll', dismissOnViewportChange, true)
      window.removeEventListener('resize', dismissOnViewportChange)
    }
  }, [open])

  function closeAndRestoreFocus() {
    setOpen(false)
    triggerRef.current?.focus({ preventScroll: true })
  }

  function handleMenuKey(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape' || event.key === 'Tab') {
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
      }
      closeAndRestoreFocus()
      return
    }

    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
    event.preventDefault()
    const items = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="menuitem"]'))
    const index = items.findIndex((item) => item === document.activeElement)
    const offset = event.key === 'ArrowDown' ? 1 : -1
    items[(index + offset + items.length) % items.length]?.focus()
  }

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className="boardsTabMenu spaceButton"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen((current) => !current)}
      >
        <Icon name="menu-kebab-vertical-light" />
      </button>
      {open && createPortal(
        <div
          id={menuId}
          ref={menuRef}
          className="boardsTabPopover"
          role="menu"
          aria-label={label}
          onKeyDown={handleMenuKey}
        >
          <button type="button" className="spaceButton" role="menuitem" tabIndex={-1}
            onClick={() => { closeAndRestoreFocus(); onRename() }}>
            <Icon name="edit-light" />{t('boards.rename')}
          </button>
          <button type="button" className="danger spaceButton" role="menuitem" tabIndex={-1}
            onClick={() => { closeAndRestoreFocus(); onDelete() }}>
            <Icon name="trash-bin-trash-light" />{t('boards.delete')}
          </button>
        </div>,
        document.body,
      )}
    </>
  )
}
