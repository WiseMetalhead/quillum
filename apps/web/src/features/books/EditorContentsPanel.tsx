import { useEffect, useId, useRef } from 'react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Icon } from '../../icons/Icon'

const OPEN_MENU = '.contentsAddMenu, .bookItemMenuPopover'

type Props = {
  children: ReactNode
  disabled: boolean
  mobileOpen: boolean
  edgeEnabled: boolean
  edgeOpen: boolean
  onEdgeChange: (open: boolean) => void
}

export function EditorContentsPanel({
  children, disabled, mobileOpen, edgeEnabled, edgeOpen, onEdgeChange,
}: Props) {
  const { t } = useTranslation()
  const panelId = useId()
  const panel = useRef<HTMLElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const hoverTimer = useRef<number | undefined>(undefined)

  function cancelHover() {
    window.clearTimeout(hoverTimer.current)
  }

  useEffect(() => {
    if (!edgeEnabled) return
    return () => {
      cancelHover()
      onEdgeChange(false)
    }
  }, [edgeEnabled, onEdgeChange])

  useEffect(() => {
    if (!edgeEnabled || !edgeOpen) return
    if (trigger.current?.matches(':focus-visible')) panel.current?.focus()

    function dismissOutside(event: Event) {
      if (!(event.target instanceof Node)) return
      if (panel.current?.contains(event.target) || trigger.current?.contains(event.target)) return
      onEdgeChange(false)
    }
    function dismissOnEscape(event: KeyboardEvent) {
      if (event.key !== 'Escape' || event.defaultPrevented) return
      if (panel.current?.querySelector(OPEN_MENU)) return
      if (panel.current?.contains(document.activeElement)) trigger.current?.focus()
      onEdgeChange(false)
    }
    document.addEventListener('pointerdown', dismissOutside)
    document.addEventListener('focusin', dismissOutside)
    document.addEventListener('keydown', dismissOnEscape)
    return () => {
      document.removeEventListener('pointerdown', dismissOutside)
      document.removeEventListener('focusin', dismissOutside)
      document.removeEventListener('keydown', dismissOnEscape)
    }
  }, [edgeEnabled, edgeOpen, onEdgeChange])

  return (
    <>
      {edgeEnabled && (
        <button
          ref={trigger}
          type="button"
          className="editorContentsEdge spaceButton"
          aria-label={t(edgeOpen ? 'editorShell.collapseContents' : 'editorShell.openContents')}
          aria-controls={panelId}
          aria-expanded={edgeOpen}
          onPointerEnter={(event) => {
            if (event.pointerType !== 'mouse' || event.buttons || edgeOpen) return
            cancelHover()
            hoverTimer.current = window.setTimeout(() => onEdgeChange(true), 250)
          }}
          onPointerLeave={cancelHover}
          onClick={() => {
            cancelHover()
            onEdgeChange(!edgeOpen)
          }}
        >
          <Icon name="arrow-right-1" />
        </button>
      )}
      <aside
        ref={panel}
        id={panelId}
        className={`contentsPanel ${mobileOpen ? 'mobileOpen' : ''} ${edgeEnabled && edgeOpen ? 'edgeOpen' : ''}`}
        aria-label={t('editorShell.tableOfContents')}
        tabIndex={edgeEnabled && edgeOpen ? -1 : undefined}
        inert={disabled}
        onPointerLeave={(event) => {
          if (!edgeEnabled || event.pointerType !== 'mouse' || event.buttons) return
          if (event.currentTarget.matches(':focus-visible') || event.currentTarget.querySelector(':focus-visible')) return
          if (!event.currentTarget.querySelector(OPEN_MENU)) onEdgeChange(false)
        }}
      >
        {children}
      </aside>
    </>
  )
}
