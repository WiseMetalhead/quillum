import { type FormEvent, type RefObject, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { apiRequest } from '../../api/client'
import { Icon } from '../../icons/Icon'
import { ActionDialog } from '../shared/ActionDialog'
import { MobileSettingsSheet } from '../shared/MobileSettingsSheet'
import { useMobileDialogTransition } from '../shared/useMobileDialogTransition'
import { useMobileViewport } from '../shared/useMobileViewport'
import type { GlossaryArticleAlias } from './GlossaryTypes'
import { useGlossaryAttributeOnline } from './useGlossaryAttributeEnvironment'
import './GlossaryArticleAliases.css'

type Props = {
  articleId: string
  aliases: GlossaryArticleAlias[]
  manuscriptId: string
  editing: boolean
  onAliasesChange: (aliases: GlossaryArticleAlias[]) => void
  onError: (error: string) => void
}

type AliasDialogProps = {
  alias: GlossaryArticleAlias | null
  initialFocusRef: RefObject<HTMLInputElement | null>
  name: string
  busy: boolean
  online: boolean
  onNameChange: (name: string) => void
  onSubmit: (event: FormEvent<HTMLFormElement>, close: () => void) => void
  onClose: () => void
}

type AliasFormProps = Omit<AliasDialogProps, 'alias' | 'onClose'> & {
  close: () => void
  mobile?: boolean
  closing?: boolean
}

function AliasForm({ initialFocusRef, name, busy, online, onNameChange, onSubmit, close, mobile = false, closing = false }: AliasFormProps) {
  const { t } = useTranslation()
  return (
    <form className={`glossaryAliasForm ${mobile ? 'glossaryAliasMobileForm' : ''}`.trim()} onSubmit={(event) => onSubmit(event, close)}>
      <label className="dialogField">
        <span>{t('glossary.aliasName')}</span>
        <input ref={initialFocusRef} required maxLength={240} value={name} onChange={(event) => onNameChange(event.target.value)} />
      </label>
      <footer className="standardDialogFooter">
        <button type="button" className="dialogCancel spaceButton" disabled={busy || closing} onClick={close}>{t('common.cancel')}</button>
        <button type="submit" className="dialogSubmit spaceButton" disabled={busy || closing || !online || !name.trim()}>{t(busy ? 'common.saving' : 'common.save')}</button>
      </footer>
    </form>
  )
}

function DesktopAliasDialog({ alias, initialFocusRef, name, busy, online, onNameChange, onSubmit, onClose }: AliasDialogProps) {
  const { t } = useTranslation()
  const previousFocusRef = useRef<HTMLElement | null>(
    document.activeElement instanceof HTMLElement ? document.activeElement : null,
  )
  const { backdropStateClass, close, closing } = useMobileDialogTransition({ onClose, initialFocusRef })

  useEffect(() => {
    const previousFocus = previousFocusRef.current
    return () => previousFocus?.focus({ preventScroll: true })
  }, [])

  useEffect(() => {
    function trapDialogKeyboard(event: KeyboardEvent) {
      if (event.key === 'Escape' && !busy && !closing) {
        event.preventDefault()
        event.stopImmediatePropagation()
        close()
        return
      }
      if (event.key !== 'Tab') return
      const dialog = document.querySelector<HTMLElement>('.glossaryAliasDialog')
      if (!dialog) return
      const focusable = Array.from(dialog.querySelectorAll<HTMLElement>(
        'button:not(:disabled), input:not(:disabled), [href], [tabindex]:not([tabindex="-1"])',
      ))
      if (!focusable.length) return
      const first = focusable[0]
      const last = focusable.at(-1) ?? first
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', trapDialogKeyboard, true)
    return () => document.removeEventListener('keydown', trapDialogKeyboard, true)
  }, [busy, close, closing])

  return (
    <ActionDialog
      variant="structured"
      title={t(alias ? 'glossary.editAlias' : 'glossary.addAlias')}
      description={t('glossary.aliasDialogLead')}
      closeLabel={t('common.close')}
      busy={busy || closing}
      className="glossaryAliasDialog"
      backdropClassName={`glossaryAliasBackdrop ${backdropStateClass}`}
      onClose={close}
    >
      <AliasForm initialFocusRef={initialFocusRef} name={name} busy={busy} online={online} onNameChange={onNameChange} onSubmit={onSubmit} close={close} closing={closing} />
    </ActionDialog>
  )
}

function MobileAliasDialog({ alias, initialFocusRef, name, busy, online, onNameChange, onSubmit, onClose }: AliasDialogProps) {
  const { t } = useTranslation()
  return (
    <MobileSettingsSheet title={t(alias ? 'glossary.editAlias' : 'glossary.addAlias')} busy={busy} onClose={onClose}>
      {(close) => <AliasForm mobile initialFocusRef={initialFocusRef} name={name} busy={busy} online={online} onNameChange={onNameChange} onSubmit={onSubmit} close={close} />}
    </MobileSettingsSheet>
  )
}

function AliasDialog(props: AliasDialogProps) {
  const mobile = useMobileViewport()
  return mobile ? <MobileAliasDialog {...props} /> : <DesktopAliasDialog {...props} />
}

export function GlossaryArticleAliases({
  articleId, aliases, manuscriptId, editing, onAliasesChange, onError,
}: Props) {
  const { t } = useTranslation()
  const [aliasDialogOpen, setAliasDialogOpen] = useState(false)
  const [editingAlias, setEditingAlias] = useState<GlossaryArticleAlias | null>(null)
  const [aliasName, setAliasName] = useState('')
  const [aliasBusyId, setAliasBusyId] = useState<string | null>(null)
  const online = useGlossaryAttributeOnline()
  const aliasInputRef = useRef<HTMLInputElement>(null)

  function openAliasDialog(alias: GlossaryArticleAlias | null) {
    setEditingAlias(alias)
    setAliasName(alias?.name ?? '')
    setAliasDialogOpen(true)
  }

  async function saveAlias(event: FormEvent<HTMLFormElement>, close: () => void) {
    event.preventDefault()
    if (!online || !navigator.onLine || aliasBusyId) return
    setAliasBusyId(editingAlias?.id ?? 'new')
    try {
      const endpoint = editingAlias
        ? `/api/manuscripts/${manuscriptId}/glossary/articles/${articleId}/aliases/${editingAlias.id}/`
        : `/api/manuscripts/${manuscriptId}/glossary/articles/${articleId}/aliases/`
      const payload = await apiRequest<{ alias: GlossaryArticleAlias }>(endpoint, {
        method: editingAlias ? 'PATCH' : 'POST',
        body: JSON.stringify({ name: aliasName }),
      })
      const updatedAliases = editingAlias
        ? aliases.map((alias) => alias.id === payload.alias.id ? payload.alias : alias)
        : [...aliases, payload.alias]
      onAliasesChange(updatedAliases)
      close()
    } catch (error) {
      onError(error instanceof Error ? error.message : 'alias_invalid')
    } finally {
      setAliasBusyId(null)
    }
  }

  async function deleteAlias(alias: GlossaryArticleAlias) {
    if (!online || !navigator.onLine || aliasBusyId) return
    setAliasBusyId(alias.id)
    try {
      await apiRequest(
        `/api/manuscripts/${manuscriptId}/glossary/articles/${articleId}/aliases/${alias.id}/`,
        { method: 'DELETE' },
      )
      onAliasesChange(aliases.filter((item) => item.id !== alias.id))
    } catch (error) {
      onError(error instanceof Error ? error.message : 'alias_not_found')
    } finally {
      setAliasBusyId(null)
    }
  }

  return (
    <div className="glossaryArticleAliases">
      {!online && <p className="glossaryAliasesOffline" role="status">{t('glossary.aliasesOffline')}</p>}
      {aliases.length === 0 && <p className="glossaryAttributeEmpty">{t('glossary.noAliases')}</p>}
      {(aliases.length > 0 || editing) && (
        <ul className="glossaryAliasList">
          {aliases.map((alias) => (
            <li key={alias.id} className="glossaryAliasRow">
              <button type="button" className="glossaryAliasEdit spaceButton" aria-haspopup="dialog"
                disabled={!online || aliasBusyId !== null} onClick={() => openAliasDialog(alias)}>{alias.name}</button>
              {editing && (
                <button type="button" className="glossaryAliasDelete spaceButton" disabled={!online || aliasBusyId !== null}
                  aria-label={t('glossary.deleteAlias', { name: alias.name })} onClick={() => void deleteAlias(alias)}>
                  <Icon name="trash-bin-trash-light" />
                </button>
              )}
            </li>
          ))}
          {editing && (
            <li className="glossaryAliasAddItem">
              <button type="button" className="spaceButton glossaryArticleInlineAction glossaryAliasAdd"
                aria-haspopup="dialog" disabled={!online || aliasBusyId !== null} onClick={() => openAliasDialog(null)}>
                <Icon name="add-square-light" />
                {t('glossary.addAliasShort')}
              </button>
            </li>
          )}
        </ul>
      )}
      {aliasDialogOpen && <AliasDialog
        alias={editingAlias}
        initialFocusRef={aliasInputRef}
        name={aliasName}
        busy={aliasBusyId !== null}
        online={online}
        onNameChange={setAliasName}
        onSubmit={saveAlias}
        onClose={() => setAliasDialogOpen(false)}
      />}
    </div>
  )
}
