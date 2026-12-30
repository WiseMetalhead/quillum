import { type RefObject, useLayoutEffect, useRef } from 'react'
import { type Editor, Extension } from '@tiptap/core'
import { Plugin, type Selection, TextSelection } from '@tiptap/pm/state'
import type { EditorToolbarLayout } from './EditorPreferences'

type Options = {
  editor: Editor | null
  layout: EditorToolbarLayout
  contextualEnabled: boolean
  hasIllustrationControls: boolean
  canvasRef: RefObject<HTMLDivElement | null>
  headerRef: RefObject<HTMLElement | null>
  closeFormatMenu: () => void
}

const gutter = 10

export const ScrollPastFloatingEditorControls = Extension.create({
  name: 'scrollPastFloatingEditorControls',
  addProseMirrorPlugins() {
    return [new Plugin({
      props: {
        handleScrollToSelection(view) {
          const panel = view.dom.closest('.editorToolbarLayout-bottom, .editorToolbarLayout-contextual')
          const canvas = view.dom.closest<HTMLElement>('.editorCanvas')
          const header = panel?.querySelector('.editorDocumentHeader')
          if (!panel || !canvas || !header) return false
          const dock = panel.querySelector('.editorFloatingControls[data-visible="true"]')
          const top = header.getBoundingClientRect().bottom + gutter
          const bottom = (panel.classList.contains('editorToolbarLayout-bottom') && dock
            ? dock.getBoundingClientRect().top
            : canvas.getBoundingClientRect().bottom) - gutter
          const caret = view.coordsAtPos(view.state.selection.head)
          const shift = caret.top < top ? caret.top - top : Math.max(0, caret.bottom - bottom)
          if (!shift) return false
          canvas.scrollTop += shift
          return true
        },
      },
    })]
  },
})

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(value, max))
}

function selectionAnchor(editor: Editor, hasIllustrationControls: boolean) {
  const { selection } = editor.state
  if (hasIllustrationControls) {
    const node = editor.view.nodeDOM(selection.from)
    if (node instanceof HTMLElement) {
      const rect = node.getBoundingClientRect()
      return { x: (rect.left + rect.right) / 2, top: rect.top, bottom: rect.bottom }
    }
  }

  const start = editor.view.coordsAtPos(selection.from)
  const end = editor.view.coordsAtPos(selection.to, -1)
  return {
    x: start.top === end.top ? (start.left + end.right) / 2 : start.left,
    top: start.top,
    bottom: Math.max(start.bottom, end.bottom),
  }
}

export function useFloatingEditorToolbar({
  editor,
  layout,
  contextualEnabled,
  hasIllustrationControls,
  canvasRef,
  headerRef,
  closeFormatMenu,
}: Options) {
  const dockRef = useRef<HTMLDivElement>(null)
  const refreshRef = useRef<() => void>(null)

  useLayoutEffect(() => {
    refreshRef.current?.()
  })

  useLayoutEffect(() => {
    const canvas = canvasRef.current
    const header = headerRef.current
    const dock = dockRef.current
    const panel = dock?.offsetParent
    if (layout === 'classic' || !canvas || !header || !dock || !(panel instanceof HTMLElement)) return

    let frame: number | null = null
    let selecting = false
    let contextSelection: Selection | null = null
    let dismissedSelection: Selection | null = null

    function visibility(visible: boolean) {
      if (!dock) return
      dock.dataset.visible = String(visible)
      dock.inert = !visible
    }

    function positionMenu(top: number, bottom: number, left: number, right: number) {
      if (!dock) return
      const selector = dock.querySelector<HTMLElement>('.formatSelector')
      if (!selector) return
      const rect = selector.getBoundingClientRect()
      const above = rect.top - top - 8
      const below = bottom - rect.bottom - 8
      const preferAbove = layout === 'bottom'
      const menuAbove = preferAbove ? above >= 156 || above >= below : below < 156 && above > below
      const width = Math.min(190, right - left)
      dock.dataset.menuSide = menuAbove ? 'above' : 'below'
      dock.style.setProperty('--editor-format-menu-height', `${Math.max(28, menuAbove ? above : below)}px`)
      dock.style.setProperty('--editor-format-menu-width', `${width}px`)
      dock.style.setProperty('--editor-format-menu-offset', `${clamp(rect.left, left, right - width) - rect.left}px`)
    }

    function update() {
      if (!canvas || !dock || !header || !(panel instanceof HTMLElement)) return
      const bounds = canvas.getBoundingClientRect()
      const container = panel.getBoundingClientRect()
      const headerBottom = header.getBoundingClientRect().bottom
      const left = bounds.left + gutter
      const right = bounds.left + canvas.clientWidth - gutter
      const top = Math.max(bounds.top, headerBottom) + gutter
      const bottom = bounds.bottom - gutter
      dock.style.maxWidth = `${Math.max(0, right - left)}px`
      const width = dock.offsetWidth
      const dockHeight = dock.offsetHeight

      if (layout === 'bottom') {
        panel.style.setProperty('--editor-dock-height', `${dockHeight}px`)
        dock.style.left = `${(left + right - width) / 2 - container.left}px`
        dock.style.top = `${Math.max(top, bottom - dockHeight) - container.top}px`
        visibility(true)
        positionMenu(top, bottom, left, right)
        return
      }

      if (!editor || editor.isDestroyed || !contextualEnabled || selecting) {
        visibility(false)
        return
      }
      const { selection } = editor.state
      if (contextSelection && !contextSelection.eq(selection)) contextSelection = null
      if (dismissedSelection && !dismissedSelection.eq(selection)) dismissedSelection = null
      const hasText = selection instanceof TextSelection && !selection.empty
      const focused = editor.isFocused || dock.contains(document.activeElement)
      if (!focused || dismissedSelection || (!contextSelection && !hasText && !hasIllustrationControls)) {
        visibility(false)
        return
      }

      const anchor = selectionAnchor(editor, hasIllustrationControls)
      if (anchor.bottom < top || anchor.top > bottom || dockHeight > bottom - top) {
        visibility(false)
        return
      }
      const above = anchor.top - gutter - dockHeight
      const below = anchor.bottom + gutter
      const y = above >= top ? above : below + dockHeight <= bottom ? below : top
      dock.style.left = `${clamp(anchor.x - width / 2, left, right - width) - container.left}px`
      dock.style.top = `${y - container.top}px`
      visibility(true)
      positionMenu(top, bottom, left, right)
    }

    function scheduleUpdate() {
      if (frame !== null) return
      frame = window.requestAnimationFrame(() => {
        frame = null
        update()
      })
    }

    function dismiss() {
      if (!editor || editor.isDestroyed) return
      dismissedSelection = editor.state.selection
      contextSelection = null
      visibility(false)
      closeFormatMenu()
    }

    function handleContextMenu(event: MouseEvent) {
      if (!editor || editor.isDestroyed || !contextualEnabled || event.shiftKey) return
      const bounds = header?.getBoundingClientRect()
      if (event.button === 2 && bounds && event.clientY < bounds.bottom) return
      event.preventDefault()
      const { view, state } = editor
      const current = state.selection
      const clicked = event.button === 2
        ? view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos ?? TextSelection.atEnd(state.doc).head
        : current.head
      if (clicked < current.from || clicked > current.to || current.empty) {
        view.dispatch(state.tr.setSelection(TextSelection.near(state.doc.resolve(clicked))))
      }
      view.focus()
      dismissedSelection = null
      contextSelection = editor.state.selection
      selecting = false
      scheduleUpdate()
    }

    function handlePointerDown(event: PointerEvent) {
      if (!contextualEnabled || !(event.target instanceof Node) || dock?.contains(event.target)) return
      dismiss()
      selecting = event.button === 0 && Boolean(canvas?.contains(event.target))
      if (selecting) dismissedSelection = null
    }

    function handlePointerEnd() {
      if (!selecting) return
      selecting = false
      scheduleUpdate()
    }

    function handleFocus(event: FocusEvent) {
      if (!(event.target instanceof Node) || dock?.contains(event.target) || editor?.view.dom.contains(event.target)) {
        scheduleUpdate()
      } else {
        dismiss()
      }
    }

    function handleEscape(event: KeyboardEvent) {
      if (event.key === 'Escape' && !dock?.querySelector('.formatDropdown')) dismiss()
    }

    const observer = new ResizeObserver(scheduleUpdate)
    observer.observe(canvas)
    observer.observe(header)
    observer.observe(dock)
    canvas.addEventListener('scroll', scheduleUpdate, { passive: true })
    window.addEventListener('resize', scheduleUpdate)
    if (layout === 'contextual') {
      editor?.on('transaction', scheduleUpdate)
      canvas.addEventListener('contextmenu', handleContextMenu)
      document.addEventListener('pointerdown', handlePointerDown, true)
      document.addEventListener('pointerup', handlePointerEnd, true)
      document.addEventListener('pointercancel', handlePointerEnd, true)
      document.addEventListener('focusin', handleFocus)
      document.addEventListener('keydown', handleEscape)
    }
    refreshRef.current = update
    update()

    return () => {
      refreshRef.current = null
      if (frame !== null) window.cancelAnimationFrame(frame)
      observer.disconnect()
      canvas.removeEventListener('scroll', scheduleUpdate)
      window.removeEventListener('resize', scheduleUpdate)
      editor?.off('transaction', scheduleUpdate)
      canvas.removeEventListener('contextmenu', handleContextMenu)
      document.removeEventListener('pointerdown', handlePointerDown, true)
      document.removeEventListener('pointerup', handlePointerEnd, true)
      document.removeEventListener('pointercancel', handlePointerEnd, true)
      document.removeEventListener('focusin', handleFocus)
      document.removeEventListener('keydown', handleEscape)
      panel.style.removeProperty('--editor-dock-height')
      visibility(false)
    }
  }, [canvasRef, closeFormatMenu, contextualEnabled, editor, hasIllustrationControls, headerRef, layout])

  return dockRef
}
