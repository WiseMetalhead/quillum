import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { HTMLAttributes, KeyboardEvent, MouseEventHandler, ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { MobileLibraryActionSheet } from './MobileLibraryActionSheet'
import type { LibraryAction } from './MobileLibraryActionSheet'
import { isMobileViewport } from './useMobileViewport'
import './ContextActionMenu.css'

const LONG_PRESS_DELAY = 520
const LONG_PRESS_MOVE_LIMIT = 10
const VIEWPORT_MARGIN = 8
const POINTER_GAP = 6

type PointerMenu = { kind: 'pointer'; trigger: HTMLElement; x: number; y: number }
type OpenMenu = PointerMenu | { kind: 'sheet'; trigger: HTMLElement }
type TouchPress = { pointerId: number; x: number; y: number; timer: number }
type TriggerProps = HTMLAttributes<HTMLButtonElement> & { 'data-context-actions'?: 'open' | 'closed' }

type Props = {
  menuTitle: string
  actions: LibraryAction[]
  className?: string
  ariaLabel?: string
  onClick: MouseEventHandler<HTMLButtonElement>
  children: ReactNode
}

export function ContextActionMenuButton({ menuTitle, actions, className, ariaLabel, onClick, children }: Props) {
  const [menu, setMenu] = useState<OpenMenu | null>(null)
  const touchPress = useRef<TouchPress | null>(null)
  const lastPointerWasTouch = useRef(false)
  const suppressClick = useRef(false)
  const enabled = actions.length > 0
  const closeMenu = useCallback(() => setMenu(null), [])

  function cancelTouchPress() {
    window.clearTimeout(touchPress.current?.timer)
    touchPress.current = null
  }

  useEffect(() => () => window.clearTimeout(touchPress.current?.timer), [])

  function openTouchMenu(trigger: HTMLElement) {
    cancelTouchPress()
    suppressClick.current = true
    trigger.focus({ preventScroll: true })
    setMenu({ kind: 'sheet', trigger })
  }

  function openFromKeyboard(trigger: HTMLElement) {
    cancelTouchPress()
    if (isMobileViewport()) {
      trigger.focus({ preventScroll: true })
      setMenu({ kind: 'sheet', trigger })
      return
    }

    const bounds = trigger.getBoundingClientRect()
    setMenu({ kind: 'pointer', trigger, x: bounds.left + VIEWPORT_MARGIN, y: bounds.bottom })
  }

  const triggerProps: TriggerProps = enabled ? {
    'data-context-actions': menu ? 'open' : 'closed',
    'aria-haspopup': menu?.kind === 'sheet' ? 'dialog' : 'menu',
    'aria-expanded': menu !== null,
    'aria-keyshortcuts': 'Shift+F10',
    onPointerDown(event) {
      cancelTouchPress()
      suppressClick.current = false
      lastPointerWasTouch.current = event.pointerType === 'touch'
      if (!lastPointerWasTouch.current || !event.isPrimary || event.button !== 0 || menu?.kind === 'sheet') return

      const { currentTarget: trigger, pointerId, clientX: x, clientY: y } = event
      touchPress.current = {
        pointerId, x, y,
        timer: window.setTimeout(() => openTouchMenu(trigger), LONG_PRESS_DELAY),
      }
    },
    onPointerMove(event) {
      const press = touchPress.current
      if (press?.pointerId === event.pointerId
        && Math.hypot(event.clientX - press.x, event.clientY - press.y) > LONG_PRESS_MOVE_LIMIT) {
        cancelTouchPress()
      }
    },
    onPointerUp: cancelTouchPress,
    onPointerCancel: cancelTouchPress,
    onPointerLeave: cancelTouchPress,
    onClickCapture(event) {
      if (!suppressClick.current || event.detail === 0) return
      suppressClick.current = false
      event.preventDefault()
      event.stopPropagation()
    },
    onContextMenu(event) {
      event.preventDefault()
      event.stopPropagation()
      const nativeEvent = event.nativeEvent
      const pointerType = 'pointerType' in nativeEvent ? nativeEvent.pointerType : ''
      // The platform may report a touch hold before our timer. Honor it once while the press is valid.
      if (pointerType === 'touch' || (!pointerType && lastPointerWasTouch.current)) {
        if (touchPress.current) openTouchMenu(event.currentTarget)
        return
      }

      if (event.button !== 2 && !event.ctrlKey && !pointerType) {
        openFromKeyboard(event.currentTarget)
        return
      }

      cancelTouchPress()
      suppressClick.current = event.ctrlKey
      setMenu({ kind: 'pointer', trigger: event.currentTarget, x: event.clientX, y: event.clientY })
    },
    onKeyDown(event) {
      if (event.key !== 'ContextMenu' && !(event.shiftKey && event.key === 'F10')) return
      event.preventDefault()
      event.stopPropagation()
      openFromKeyboard(event.currentTarget)
    },
  } : {}

  return (
    <>
      <button type="button" className={className} aria-label={ariaLabel} onClick={onClick} {...triggerProps}>
        {children}
      </button>
      {enabled && menu?.kind === 'pointer' && (
        <PointerActionMenu menu={menu} title={menuTitle} actions={actions} onClose={closeMenu} />
      )}
      {enabled && menu?.kind === 'sheet' && (
        <MobileLibraryActionSheet
          open
          title={menuTitle}
          actions={actions}
          dismissOnSelect
          showOnWideViewport
          onClose={closeMenu}
        />
      )}
    </>
  )
}

function PointerActionMenu({ menu, title, actions, onClose }: {
  menu: PointerMenu
  title: string
  actions: LibraryAction[]
  onClose: () => void
}) {
  const surfaceRef = useRef<HTMLDivElement>(null)
  const itemsRef = useRef<HTMLDivElement>(null)

  function restoreFocus() {
    menu.trigger.focus({ preventScroll: true })
    onClose()
  }

  useLayoutEffect(() => {
    const surface = surfaceRef.current
    if (!surface) return

    function positionSurface(element: HTMLDivElement) {
      // Layout dimensions stay stable while the popover scales in.
      const { offsetWidth: width, offsetHeight: height } = element
      const { clientWidth, clientHeight } = document.documentElement
      const left = placeMenu(menu.x, width, clientWidth)
      const top = placeMenu(menu.y, height, clientHeight)
      const originX = Math.max(0, Math.min(menu.x - left, width))
      const originY = Math.max(0, Math.min(menu.y - top, height))
      element.style.left = `${left}px`
      element.style.top = `${top}px`
      element.style.transformOrigin = `${originX}px ${originY}px`
    }

    positionSurface(surface)

    if (!surface.contains(document.activeElement)) {
      const focusTarget = surface.querySelector<HTMLButtonElement>('button:not(:disabled)') ?? itemsRef.current
      focusTarget?.focus({ preventScroll: true })
    }

    const observer = new ResizeObserver(() => positionSurface(surface))
    observer.observe(surface)
    return () => observer.disconnect()
  }, [menu, actions])

  useEffect(() => {
    function dismissOutside(event: PointerEvent) {
      if (event.target instanceof Node && !surfaceRef.current?.contains(event.target)) onClose()
    }

    function dismissOnViewportChange(event: Event) {
      if (event.target instanceof Node && surfaceRef.current?.contains(event.target)) return
      if (surfaceRef.current?.contains(document.activeElement)) menu.trigger.focus({ preventScroll: true })
      onClose()
    }

    document.addEventListener('pointerdown', dismissOutside, true)
    window.addEventListener('resize', dismissOnViewportChange)
    window.addEventListener('scroll', dismissOnViewportChange, true)
    return () => {
      document.removeEventListener('pointerdown', dismissOutside, true)
      window.removeEventListener('resize', dismissOnViewportChange)
      window.removeEventListener('scroll', dismissOnViewportChange, true)
    }
  }, [menu.trigger, onClose])

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape' || event.key === 'Tab') {
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
      }
      restoreFocus()
      return
    }

    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return
    event.preventDefault()
    const items = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'))
    const currentIndex = items.findIndex((item) => item === document.activeElement)
    if (event.key === 'Home') items[0]?.focus()
    if (event.key === 'End') items.at(-1)?.focus()
    if (event.key === 'ArrowDown') (items[currentIndex + 1] ?? items[0])?.focus()
    if (event.key === 'ArrowUp') (items[currentIndex - 1] ?? items.at(-1))?.focus()
  }

  return createPortal(
    <div
      className="contextActionPopover"
      ref={surfaceRef}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) onClose()
      }}
    >
      <div role="menu" aria-label={title} tabIndex={-1} ref={itemsRef} onKeyDown={handleKeyDown}>
        {actions.map((action) => (
          <div className="contextActionRow" role="presentation" key={action.key}>
            {action.separatorBefore && <div className="contextActionSeparator" role="separator" />}
            <button
              type="button"
              role="menuitem"
              className={action.danger ? 'contextAction danger' : 'contextAction'}
              tabIndex={-1}
              disabled={action.disabled}
              onClick={() => {
                restoreFocus()
                action.onSelect?.()
              }}
            >
              {action.icon}
              <span>{action.label}</span>
              {action.trailing}
            </button>
          </div>
        ))}
      </div>
    </div>,
    document.body,
  )
}

function placeMenu(anchor: number, size: number, viewport: number) {
  const after = anchor + POINTER_GAP
  const before = anchor - size - POINTER_GAP
  const limit = viewport - size - VIEWPORT_MARGIN
  const position = after > limit && before >= VIEWPORT_MARGIN ? before : after
  return Math.max(VIEWPORT_MARGIN, Math.min(position, limit))
}
