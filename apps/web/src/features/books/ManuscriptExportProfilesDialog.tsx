import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ApiError, apiRequest } from '../../api/client'
import { Icon } from '../../icons/Icon'
import { ActionDialog } from '../shared/ActionDialog'
import type { ManuscriptExportProfile } from './ManuscriptExports'

type Props = {
  profiles: ManuscriptExportProfile[]
  profilesUrl: string
  onDelete: (id: string) => void
  onClose: () => void
}

export function ManuscriptExportProfilesDialog({ profiles, profilesUrl, onDelete, onClose }: Props) {
  const { t } = useTranslation()
  const [target, setTarget] = useState<ManuscriptExportProfile | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [error, setError] = useState('')
  const focusRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    const focusButton = focusRef.current
    const dialog = focusButton?.closest<HTMLElement>('section[aria-modal="true"]')
    if (!dialog) return
    if (!deleting) focusButton?.focus()

    function keepFocusInDialog(event: KeyboardEvent) {
      if (event.key !== 'Tab') return
      const buttons = dialog?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')
      const first = buttons?.[0]
      const last = buttons?.[buttons.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last?.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first?.focus()
      }
    }

    dialog.addEventListener('keydown', keepFocusInDialog)
    return () => dialog.removeEventListener('keydown', keepFocusInDialog)
  }, [deleting, target])

  function cancelDelete() {
    setTarget(null)
    setError('')
  }

  async function deleteProfile() {
    if (!target || deleting) return
    setDeleting(true)
    setError('')
    try {
      await apiRequest(`${profilesUrl}${target.id}/`, { method: 'DELETE' })
      onDelete(target.id)
      setTarget(null)
    } catch (err) {
      setError(err instanceof ApiError
        ? t(`errors.${err.code}`, { defaultValue: t('exports.profileDeleteFailed') })
        : t('exports.profileDeleteFailed'))
    } finally {
      setDeleting(false)
    }
  }

  return (
    <ActionDialog
      variant="compact"
      role={target ? 'alertdialog' : 'dialog'}
      title={t(target ? 'exports.deleteProfile' : 'exports.manageProfiles')}
      closeLabel={t('common.close')}
      backdropClassName="exportProfilesBackdrop"
      busy={deleting}
      onClose={onClose}
      escapeAction={target ? cancelDelete : onClose}
    >
      <div className="compactDialogSection">
        {target ? (
          <p>{t('exports.deleteProfileLead', { name: target.name })}</p>
        ) : profiles.length ? (
          <ul className="exportProfileList">
            {profiles.map((profile) => (
              <li key={profile.id}>
                <div>
                  <strong>{profile.name}</strong>
                  <small>{t('exports.profileSummary', {
                    format: t(`exports.formats.${profile.format}.label`),
                    count: profile.selectedItemIds.length,
                  })}</small>
                </div>
                <button
                  type="button"
                  className="compactDialogSecondaryAction"
                  aria-label={t('exports.deleteProfileNamed', { name: profile.name })}
                  onClick={() => setTarget(profile)}
                >
                  <Icon name="trash-bin-trash-light" />
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p>{t('exports.noSavedProfiles')}</p>
        )}
        {error && <p className="fieldError" role="alert">{error}</p>}
      </div>
      <footer className="compactDialogFooter">
        <button
          ref={focusRef}
          type="button"
          className="compactDialogSecondaryAction"
          disabled={deleting}
          onClick={target ? cancelDelete : onClose}
        >
          {t(target ? 'common.cancel' : 'common.close')}
        </button>
        {target && (
          <button type="button" className="compactDialogPrimaryAction danger" disabled={deleting} onClick={() => void deleteProfile()}>
            {t(deleting ? 'account.deleting' : 'common.delete')}
          </button>
        )}
      </footer>
    </ActionDialog>
  )
}
