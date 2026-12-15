import { type FormEvent, type KeyboardEvent, type ReactNode, useEffect, useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Icon } from '../../icons/Icon'
import { ActionDialog } from '../shared/ActionDialog'
import { useMobileDialogTransition } from '../shared/useMobileDialogTransition'
import { GlossaryAttributeMobileSheet } from './GlossaryAttributeManager'

const sections = ['standard', 'custom'] as const
type AttributeSection = (typeof sections)[number]

export function GlossaryAttributeValueDialog({
  busy, dirty, online, mobile, creating, onBackFromCreate, onClose, onDiscard, onSave,
  standardFields, customFields, feedback, addFieldAction, createField, sheetOpen,
}: {
  busy: boolean
  dirty: boolean
  online: boolean
  mobile: boolean
  creating: boolean
  onBackFromCreate: () => void
  onClose: () => void
  onDiscard: () => void
  onSave: () => Promise<boolean>
  standardFields?: ReactNode
  customFields: ReactNode
  feedback?: ReactNode
  addFieldAction: ReactNode
  createField?: ReactNode
  sheetOpen: boolean
}) {
  const { t } = useTranslation()
  const [confirmDiscard, setConfirmDiscard] = useState(false)
  const [section, setSection] = useState<AttributeSection>(
    standardFields && !creating && !sheetOpen ? 'standard' : 'custom',
  )
  const tabsId = useId()
  const hasTabs = Boolean(standardFields)
  const activeSection = hasTabs ? section : 'custom'
  const formRef = useRef<HTMLFormElement>(null)
  const keepEditingRef = useRef<HTMLButtonElement>(null)
  const discardAfterSheetExit = useRef(false)
  const { backdropStateClass, closing, close } = useMobileDialogTransition({
    onClose, initialFocusRef: formRef,
  })
  const savingDisabled = busy || closing || !dirty || !online
  const desktopConfirm = !mobile && confirmDiscard
  const blockedBySheet = sheetOpen || (mobile && confirmDiscard)

  useEffect(() => {
    if (confirmDiscard) keepEditingRef.current?.focus()
  }, [confirmDiscard])

  function resumeEditing() {
    setConfirmDiscard(false)
    requestAnimationFrame(() => formRef.current?.focus())
  }

  function requestClose() {
    if (busy || closing || blockedBySheet) return
    if (confirmDiscard) resumeEditing()
    else if (creating) onBackFromCreate()
    else if (dirty) setConfirmDiscard(true)
    else close()
  }

  async function saveAndClose() {
    if (!savingDisabled && await onSave()) close()
    else resumeEditing()
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!confirmDiscard) await saveAndClose()
  }

  function discardAndClose() {
    onDiscard()
    close()
  }

  function closeMobileConfirmation() {
    if (discardAfterSheetExit.current) {
      discardAfterSheetExit.current = false
      setConfirmDiscard(false)
      discardAndClose()
    } else {
      resumeEditing()
    }
  }

  function navigateTabs(event: KeyboardEvent<HTMLDivElement>) {
    let next: AttributeSection
    switch (event.key) {
      case 'ArrowLeft':
      case 'ArrowRight':
        next = activeSection === 'standard' ? 'custom' : 'standard'
        break
      case 'Home':
        next = 'standard'
        break
      case 'End':
        next = 'custom'
        break
      default:
        return
    }
    event.preventDefault()
    setSection(next)
    event.currentTarget.querySelector<HTMLButtonElement>(`[data-attribute-section="${next}"]`)?.focus()
  }

  return <>
    <ActionDialog
      title={t(creating ? 'glossary.attributes.addField' : desktopConfirm ? 'glossary.attributes.unsaved' : 'glossary.attributes.editAttributes')}
      closeLabel={t('common.close')}
      variant="structured"
      className="glossaryAttributeValueDialog glossaryCategoryView"
      backdropClassName={`glossaryCategoryBackdrop ${backdropStateClass}`}
      mobileBackLabel={t('common.back')}
      mobileBackAction={requestClose}
      mobilePrimaryAction={{
        label: t('common.save'),
        icon: <Icon name="diskette-light" />,
        disabled: savingDisabled || confirmDiscard,
        onClick: () => formRef.current?.requestSubmit(),
      }}
      busy={busy || closing || blockedBySheet}
      onClose={requestClose}
    >
      {hasTabs && !creating && !desktopConfirm && (
        <div className="glossaryAttributeValueTabBar" inert={blockedBySheet}>
          <div className="glossaryAttributeValueTabs" role="tablist"
            aria-label={t('glossary.attributes.editAttributes')} onKeyDown={navigateTabs}>
            {sections.map((item) => (
              <button key={item} type="button" className="spaceButton" role="tab"
                id={`${tabsId}-${item}-tab`} data-attribute-section={item}
                aria-controls={`${tabsId}-${item}-panel`} aria-selected={activeSection === item}
                tabIndex={activeSection === item ? 0 : -1} onClick={() => setSection(item)}>
                {t(item === 'standard' ? 'glossary.attributes.standardFields' : 'glossary.attributes.customFields')}
              </button>
            ))}
          </div>
        </div>
      )}
      <div className="glossaryAttributeValueBody" inert={blockedBySheet}>
        <form ref={formRef} tabIndex={-1} className="glossaryAttributeValueForm"
          onSubmit={(event) => void submit(event)} hidden={creating || desktopConfirm} inert={confirmDiscard}>
          {hasTabs && (
            <div role="tabpanel" id={`${tabsId}-standard-panel`}
              aria-labelledby={`${tabsId}-standard-tab`} hidden={activeSection !== 'standard'}>
              {standardFields}
            </div>
          )}
          <div className="glossaryAttributeValueCustom" role={hasTabs ? 'tabpanel' : undefined}
            id={`${tabsId}-custom-panel`}
            aria-labelledby={hasTabs ? `${tabsId}-custom-tab` : undefined} hidden={activeSection !== 'custom'}>
            {customFields}
            {addFieldAction}
          </div>
          {feedback}
        </form>
        {createField && <div hidden={desktopConfirm || (activeSection !== 'custom' && !creating)}
          className={creating ? 'glossaryAttributeCreateStep' : undefined}
          inert={confirmDiscard}>{createField}</div>}
        {desktopConfirm && (
          <section className="glossaryAttributeDiscard" aria-label={t('glossary.attributes.unsaved')}>
            <p>{t('glossary.attributes.closePrompt')}</p>
          </section>
        )}
      </div>
      {desktopConfirm && (
        <footer className="standardDialogFooter glossaryAttributeCloseActions">
          <button type="button" ref={keepEditingRef} className="spaceButton dialogCancel"
            disabled={busy || closing} onClick={resumeEditing}>
            {t('glossary.attributes.keepEditing')}
          </button>
          <button type="button" className="spaceButton dialogCancel glossaryAttributeDiscardAction"
            disabled={busy || closing} onClick={discardAndClose}>
            {t('glossary.attributes.closeWithoutSaving')}
          </button>
          <button type="button" className="spaceButton dialogSubmit"
            disabled={savingDisabled} onClick={() => void saveAndClose()}>
            {t(busy ? 'common.saving' : 'glossary.attributes.saveAndClose')}
          </button>
        </footer>
      )}
      {!creating && !desktopConfirm && (
        <footer className="standardDialogFooter glossaryAttributeDesktopFooter">
          <button type="button" className="spaceButton dialogCancel" disabled={busy || closing}
            onClick={requestClose}>{t('common.close')}</button>
          <button type="button" className="spaceButton dialogSubmit" disabled={savingDisabled}
            onClick={() => formRef.current?.requestSubmit()}>{t(busy ? 'common.saving' : 'common.save')}</button>
        </footer>
      )}
    </ActionDialog>
    {mobile && confirmDiscard && (
      <GlossaryAttributeMobileSheet title={t('glossary.attributes.unsaved')} onClose={closeMobileConfirmation} role="alertdialog">
        {(closeSheet) => <>
          <p>{t('glossary.attributes.discardPrompt')}</p>
          <footer className="standardDialogFooter">
            <button type="button" className="spaceButton dialogCancel" onClick={closeSheet}>
              {t('glossary.attributes.keepEditing')}
            </button>
            <button type="button" className="spaceButton dialogSubmit danger" onClick={() => {
              discardAfterSheetExit.current = true
              closeSheet()
            }}>
              {t('glossary.attributes.closeWithoutSaving')}
            </button>
          </footer>
        </>}
      </GlossaryAttributeMobileSheet>
    )}
  </>
}
