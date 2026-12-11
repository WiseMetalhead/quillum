import type { ReactNode, RefObject } from 'react'
import { useTranslation } from 'react-i18next'
import { ActionDialog } from '../shared/ActionDialog'
import { useMobileDialogTransition } from '../shared/useMobileDialogTransition'

type GlossaryCategoryDialogFrameProps = {
  title: string
  description?: string
  busy: boolean
  primaryAction?: {
    label: string
    icon: ReactNode
    disabled?: boolean
    onClick: () => void
  }
  initialFocusRef?: RefObject<HTMLElement | null>
  className?: string
  shouldCloseOnEscape?: () => boolean
  onClose: () => void
  children: (closeDialog: () => void) => ReactNode
}

export function GlossaryCategoryDialogFrame({
  title,
  description,
  busy,
  primaryAction,
  initialFocusRef,
  className = '',
  shouldCloseOnEscape,
  onClose,
  children,
}: GlossaryCategoryDialogFrameProps) {
  const { t } = useTranslation()
  const { backdropStateClass, close: closeDialog, closing } = useMobileDialogTransition({ onClose, initialFocusRef })
  return (
    <ActionDialog
      variant="structured"
      title={title}
      description={description}
      closeLabel={t('common.close')}
      mobileBackLabel={t('common.back')}
      mobilePrimaryAction={primaryAction ? { ...primaryAction, disabled: closing || primaryAction.disabled } : undefined}
      busy={busy}
      className={`glossaryCategoryDialog glossaryCategoryView ${className}`.trim()}
      backdropClassName={`glossaryCategoryBackdrop ${backdropStateClass}`}
      escapeAction={shouldCloseOnEscape ? () => { if (shouldCloseOnEscape()) closeDialog() } : undefined}
      onClose={closeDialog}
    >
      {children(closeDialog)}
    </ActionDialog>
  )
}
