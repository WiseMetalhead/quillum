import { type ReactNode, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Icon } from '../../icons/Icon'
import { GlossaryAttributeMobileSheet } from './GlossaryAttributeManager'

export type GlossaryRelationField<T> = {
  label: string
  summary?: ReactNode
  value: T
  onApply: (value: T) => void
  render: (value: T, onChange: (value: T) => void) => ReactNode
  canApply?: (value: T) => boolean
}

type MobileFieldProps<T> = GlossaryRelationField<T> & {
  open: boolean
  disabled: boolean
  onOpen: () => void
  onClose: () => void
}

export function GlossaryRelationMobileField<T>({
  open, disabled, onOpen, onClose, ...field
}: MobileFieldProps<T>) {
  return (
    <>
      <button type="button" className="spaceButton glossaryAttributeMobileRow"
        disabled={disabled} aria-haspopup="dialog" onClick={onOpen}>
        <span>
          <strong>{field.label}</strong>
          <span className="glossaryAttributeMobileRowValue">{field.summary || '—'}</span>
        </span>
        <Icon name="edit-light" />
      </button>
      {open && <RelationFieldSheet {...field} disabled={disabled} onClose={onClose} />}
    </>
  )
}

function RelationFieldSheet<T>({
  label, value, disabled, onClose, onApply, render, canApply,
}: GlossaryRelationField<T> & { disabled: boolean; onClose: () => void }) {
  const { t } = useTranslation()
  const [draft, setDraft] = useState(value)
  const applyDisabled = disabled || (canApply ? !canApply(draft) : false)

  return (
    <GlossaryAttributeMobileSheet title={label} onClose={onClose}>
      {(close) => (
        <form className="glossaryAttributeForm glossaryRelationMobileFieldForm" onSubmit={(event) => {
          event.preventDefault()
          event.stopPropagation()
          if (applyDisabled) return
          onApply(draft)
          close()
        }}>
          <fieldset className="glossaryRelationFields" disabled={disabled}>
            {render(draft, setDraft)}
          </fieldset>
          <footer className="standardDialogFooter">
            <button type="button" className="spaceButton dialogCancel" onClick={close}>{t('common.cancel')}</button>
            <button type="submit" className="spaceButton dialogSubmit" disabled={applyDisabled}>
              {t('glossary.attributes.applyValue')}
            </button>
          </footer>
        </form>
      )}
    </GlossaryAttributeMobileSheet>
  )
}
