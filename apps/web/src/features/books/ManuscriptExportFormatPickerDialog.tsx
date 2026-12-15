import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { Icon } from '../../icons/Icon'
import { MobileSettingsSheet } from '../shared/MobileSettingsSheet'
import { useMobileViewport } from '../shared/useMobileViewport'
import type { ManuscriptExportFormat } from './ManuscriptExports'
import '../shared/MobileChoiceList.css'

const EXPORT_FORMATS: ManuscriptExportFormat[] = [
  'markdown',
  'epub2',
  'epub3',
  'docx',
  'odt',
  'fb2',
]

type Props = {
  format: ManuscriptExportFormat
  onSelect: (format: ManuscriptExportFormat) => void
  onClose: () => void
}

export function ManuscriptExportFormatPickerDialog({ format, onSelect, onClose }: Props) {
  const { t } = useTranslation()
  const isMobile = useMobileViewport()
  const [selected, setSelected] = useState(format)

  useEffect(() => {
    if (isMobile) return
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose()
    }
    window.document.addEventListener('keydown', closeOnEscape)
    return () => window.document.removeEventListener('keydown', closeOnEscape)
  }, [isMobile, onClose])

  if (isMobile) {
    return (
      <MobileSettingsSheet
        title={t('exports.formatPickerTitle')}
        backdropClassName="exportFormatPickerSheetBackdrop"
        initialFocus="dialog"
        onClose={onClose}
      >
        {(close, finishAfterExit) => (
          <form onSubmit={(event) => {
            event.preventDefault()
            finishAfterExit(() => onSelect(selected))
          }}>
            <p className="exportFormatPickerMobileLead">{t('exports.formatPickerLead')}</p>
            <div className="mobileChoiceList exportFormatPickerMobileOptions" role="radiogroup" aria-label={t('exports.formatLabel')}>
              {EXPORT_FORMATS.map((candidate) => (
                <label key={candidate} className={selected === candidate ? 'selected' : undefined}>
                  <input
                    type="radio"
                    name="manuscript-export-format"
                    value={candidate}
                    checked={selected === candidate}
                    onChange={() => setSelected(candidate)}
                  />
                  <span>
                    <strong>{t(`exports.formats.${candidate}.label`)}</strong>
                    <small>{t(`exports.formats.${candidate}.description`)}</small>
                  </span>
                </label>
              ))}
            </div>
            <footer className="exportFormatPickerMobileActions">
              <button type="button" className="dialogCancel spaceButton" onClick={close}>{t('common.cancel')}</button>
              <button type="submit" className="dialogSubmit spaceButton">{t('exports.useFormat')}</button>
            </footer>
          </form>
        )}
      </MobileSettingsSheet>
    )
  }

  return createPortal(
    <div className="exportFormatPickerBackdrop" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose()
    }}>
      <section className="exportFormatPickerDialog" role="dialog" aria-modal="true" aria-labelledby="export-format-picker-title">
        <header>
          <div>
            <h2 id="export-format-picker-title">{t('exports.formatPickerTitle')}</h2>
            <p>{t('exports.formatPickerLead')}</p>
          </div>
          <button type="button" className="exportFormatPickerClose spaceButton" aria-label={t('common.close')} onClick={onClose}>
            <Icon name="close-square-light" />
          </button>
        </header>
        <div className="exportFormatPickerGrid" role="radiogroup" aria-label={t('exports.formatLabel')}>
          {EXPORT_FORMATS.map((candidate) => (
            <button
              key={candidate}
              type="button"
              className={`exportFormatPickerTile spaceButton ${selected === candidate ? 'active' : ''}`}
              role="radio"
              aria-checked={selected === candidate}
              onClick={() => setSelected(candidate)}
            >
              <strong>{t(`exports.formats.${candidate}.label`)}</strong>
              <small>{t(`exports.formats.${candidate}.description`)}</small>
            </button>
          ))}
        </div>
        <footer>
          <button type="button" className="exportFormatPickerSecondaryAction spaceButton" onClick={onClose}>{t('common.cancel')}</button>
          <button type="button" className="exportFormatPickerPrimaryAction spaceButton" onClick={() => onSelect(selected)}>
            <Icon name="check-circle-1-light" /> {t('exports.useFormat')}
          </button>
        </footer>
      </section>
    </div>,
    document.body,
  )
}
