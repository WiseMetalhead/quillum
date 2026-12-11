import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Icon } from '../../icons/Icon'

export type GlossaryArticleHeading = {
  id: string
  level: number
  text: string
}

type Props = {
  headings: GlossaryArticleHeading[]
  onSelect: (index: number) => void
}

export function GlossaryArticleToc({ headings, onSelect }: Props) {
  const { t } = useTranslation()
  const id = useId()
  const anchorRef = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)

  useLayoutEffect(() => {
    const documentSurface = anchorRef.current?.closest<HTMLElement>('.glossaryDocument')
    const controls = documentSurface?.querySelector<HTMLElement>('.glossaryArticleEditorControls')
    if (!documentSurface || !controls) return
    const updateOffset = () => {
      const height = controls.offsetHeight
      documentSurface.style.setProperty('--glossary-editor-controls-height', height + 'px')
      documentSurface.style.setProperty(
        '--glossary-toc-max-height',
        Math.max(48, documentSurface.clientHeight - height - 55) + 'px',
      )
    }
    updateOffset()
    const observer = new ResizeObserver(updateOffset)
    observer.observe(controls)
    observer.observe(documentSurface)
    return () => {
      observer.disconnect()
      documentSurface.style.removeProperty('--glossary-editor-controls-height')
      documentSurface.style.removeProperty('--glossary-toc-max-height')
    }
  }, [])

  useEffect(() => {
    if (!open) return
    function onPointerDown(event: PointerEvent) {
      if (event.target instanceof Node && !anchorRef.current?.contains(event.target)) setOpen(false)
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== 'Escape') return
      setOpen(false)
      const focused = document.activeElement
      if (focused && anchorRef.current?.contains(focused)) buttonRef.current?.focus({ preventScroll: true })
    }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  return (
    <div className="glossaryFloatingToc" ref={anchorRef}>
      <div className="glossaryFloatingTocControls">
        <button ref={buttonRef} type="button" className="spaceButton glossaryFloatingTocTrigger"
          title={t('glossary.tableOfContents')} aria-label={t('glossary.tableOfContents')}
          aria-controls={id} aria-expanded={open} onClick={() => setOpen((current) => !current)}>
          <Icon name="sort-by-alphabet-light" />
        </button>
        <nav id={id} className="glossaryToc" aria-label={t('glossary.tableOfContents')} hidden={!open}>
          {headings.length ? headings.map((heading, index) => (
            <button type="button" key={heading.id} className="spaceButton"
              style={{ paddingInlineStart: 10 + (heading.level - 1) * 10 }}
              onClick={() => {
                buttonRef.current?.focus({ preventScroll: true })
                setOpen(false)
                onSelect(index)
              }}>
              {heading.text}
            </button>
          )) : <p>{t('glossary.noHeadings')}</p>}
        </nav>
      </div>
    </div>
  )
}
