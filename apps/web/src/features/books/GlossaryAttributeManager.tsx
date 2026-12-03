import { type FormEvent, type ReactNode, useEffect, useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { apiRequest } from '../../api/client'
import { Icon } from '../../icons/Icon'
import { ActionDialog } from '../shared/ActionDialog'
import { CustomSelect } from '../shared/CustomSelect'
import { MobileSettingsSheet } from '../shared/MobileSettingsSheet'
import { TadpoleLoadingState } from '../shared/TadpoleLoadingState'
import { GlossaryCategoryDialogFrame } from './GlossaryCategoryDialogFrame'
import { useGlossaryAttributeMobile, useGlossaryAttributeOnline } from './useGlossaryAttributeEnvironment'
import {
  attributeError,
  attributeRequest,
  categoryAttributesPath,
  glossaryAttributeKinds,
  type CustomGlossaryAttributeKind,
  type GlossaryAttributeDefinition,
  type GlossaryAttributeOption,
} from './GlossaryAttributeTypes'
import './GlossaryAttributes.css'

export function GlossaryAttributeMobileSheet({ title, busy, onClose, children, role }: {
  title: string
  busy?: boolean
  onClose: () => void
  children: (close: () => void) => ReactNode
  role?: 'dialog' | 'alertdialog'
}) {
  return (
    <MobileSettingsSheet title={title} busy={busy} onClose={onClose} role={role} initialFocus="dialog">
      {(close) => <div className="glossaryAttributeDialogContent glossaryAttributeMobileSheetContent">{children(close)}</div>}
    </MobileSettingsSheet>
  )
}

export function GlossaryAttributeDialog({ title, busy, onClose, children }: {
  title: string
  busy?: boolean
  onClose: () => void
  children: ReactNode
}) {
  const mobile = useGlossaryAttributeMobile()
  const { t } = useTranslation()
  const content = <div className="glossaryAttributeDialogContent">{children}</div>
  return mobile ? (
    <GlossaryAttributeMobileSheet title={title} busy={busy} onClose={onClose}>
      {() => children}
    </GlossaryAttributeMobileSheet>
  ) : (
    <ActionDialog title={title} closeLabel={t('common.close')} variant="structured"
      className="glossaryAttributeDialog" busy={busy} onClose={onClose}>{content}</ActionDialog>
  )
}

type CreateFieldProps = {
  path: string
  categoryName: string
  onCreated: (field: GlossaryAttributeDefinition) => void
  onClose: () => void
}

export function GlossaryAttributeCreateForm({
  path, categoryName, onCreated, onClose, onBusyChange, disabled = false, backToValues = false, mobile = false,
}: CreateFieldProps & { onBusyChange: (busy: boolean) => void; disabled?: boolean; backToValues?: boolean; mobile?: boolean }) {
  const { t } = useTranslation()
  const [name, setName] = useState('')
  const [kind, setKind] = useState<CustomGlossaryAttributeKind>('text')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const online = useGlossaryAttributeOnline()

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (busy || disabled || !online || !name.trim()) return
    setBusy(true)
    onBusyChange(true)
    setError('')
    try {
      const result = await attributeRequest<{ field: GlossaryAttributeDefinition }>(path, 'POST', { name, kind })
      onCreated(result.field)
      onClose()
    } catch (reason) {
      setError(attributeError(reason, t))
    } finally {
      setBusy(false)
      onBusyChange(false)
    }
  }

  return (
    <form className="glossaryAttributeForm" onSubmit={(event) => void submit(event)}>
      <p>{t('glossary.attributes.categoryScope', { name: categoryName })}</p>
      <label className="dialogField">
        <span>{t('glossary.attributes.fieldName')}</span>
        <input autoFocus={!mobile} value={name} disabled={busy || disabled} maxLength={80}
          onChange={(event) => setName(event.target.value)} required />
      </label>
      <label className="dialogField">
        <span>{t('glossary.attributes.fieldType')}</span>
        <CustomSelect disabled={busy || disabled} value={kind} aria-label={t('glossary.attributes.fieldType')}
          onChange={(event) => setKind(event.target.value as CustomGlossaryAttributeKind)}>
          {glossaryAttributeKinds.map((value) => (
            <option key={value} value={value}>{t(`glossary.attributes.kinds.${value}`)}</option>
          ))}
        </CustomSelect>
      </label>
      {(!online || error) && <p className="fieldError" role="alert">{!online ? t('glossary.attributes.offline') : error}</p>}
      <footer className="standardDialogFooter">
        <button type="button" className="dialogCancel spaceButton" disabled={busy || disabled} onClick={onClose}>{t(backToValues ? 'common.back' : 'common.cancel')}</button>
        <button type="submit" className="dialogSubmit spaceButton" disabled={busy || disabled || !online || !name.trim()}>
          {t(busy ? 'common.saving' : backToValues || mobile ? 'glossary.attributes.createField' : 'glossary.attributes.addField')}
        </button>
      </footer>
    </form>
  )
}

type Mode =
  | { kind: 'list' }
  | { kind: 'add' }
  | { kind: 'edit'; field: GlossaryAttributeDefinition }
  | { kind: 'delete'; field: GlossaryAttributeDefinition }

function OptionForm({ option, disabled, onSave, onDelete }: {
  option?: GlossaryAttributeOption
  disabled: boolean
  onSave: (name: string) => void
  onDelete?: () => void
}) {
  const { t } = useTranslation()
  const [name, setName] = useState(option?.name ?? '')

  return (
    <form className="glossaryAttributeManageRow" onSubmit={(event) => {
      event.preventDefault()
      if (name.trim()) onSave(name)
    }}>
      <input value={name} placeholder={t('glossary.attributes.optionName')} disabled={disabled}
        onChange={(event) => setName(event.target.value)} aria-label={t('glossary.attributes.optionName')}
        maxLength={120} required />
      <button type="submit" className="spaceButton glossaryAttributeAction" disabled={disabled || !name.trim() || name.trim() === option?.name}>
        {t(option ? 'common.save' : 'glossary.attributes.addOption')}
      </button>
      {onDelete && <button type="button" className="spaceButton glossaryAttributeAction danger" disabled={disabled} onClick={onDelete}>
        {t('common.delete')}
      </button>}
    </form>
  )
}

export function GlossaryAttributeManager({ manuscriptId, categoryId, categoryName, onClose }: {
  manuscriptId: string
  categoryId: string
  categoryName: string
  onClose: () => void
}) {
  const { t } = useTranslation()
  const online = useGlossaryAttributeOnline()
  const mobile = useGlossaryAttributeMobile()
  const editFormId = useId()
  const [fields, setFields] = useState<GlossaryAttributeDefinition[] | null>(null)
  const [mode, setMode] = useState<Mode>({ kind: 'list' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [name, setName] = useState('')
  const [loadingAttempt, setLoadingAttempt] = useState(0)
  const path = categoryAttributesPath(manuscriptId, categoryId)

  useEffect(() => {
    if (!online) return
    const request = new AbortController()
    void apiRequest<{ fields: GlossaryAttributeDefinition[] }>(path, { signal: request.signal })
      .then((result) => { if (!request.signal.aborted) setFields(result.fields) })
      .catch((reason) => { if (!request.signal.aborted) setError(attributeError(reason, t)) })
    return () => request.abort()
  }, [path, online, t, loadingAttempt])

  const selected = (mode.kind === 'edit' || mode.kind === 'delete')
    ? fields?.find((field) => field.id === mode.field.id) : undefined
  const goToList = () => { setError(''); setMode({ kind: 'list' }) }
  const label = (field: GlossaryAttributeDefinition) => field.systemKey
    ? t(`glossary.attributes.presets.${field.systemKey}`) : field.name

  async function run<Result>(request: () => Promise<Result>, apply: (result: Result) => void) {
    if (busy || !online) return
    setBusy(true)
    setError('')
    try {
      apply(await request())
    } catch (reason) {
      setError(attributeError(reason, t))
    } finally {
      setBusy(false)
    }
  }

  function replaceField({ field }: { field: GlossaryAttributeDefinition }) {
    setFields((current) => current?.map((row) => row.id === field.id ? field : row) ?? null)
  }

  function changeOption(field: GlossaryAttributeDefinition, name: string | null, optionId?: string) {
    const base = `${path}${field.id}/options/`
    const method = name === null ? 'DELETE' : optionId ? 'PATCH' : 'POST'
    void run(() => attributeRequest<{ field: GlossaryAttributeDefinition }>(
      optionId ? `${base}${optionId}/` : base,
      method,
      name === null ? undefined : { name },
    ), replaceField)
  }

  const disabled = busy || !online
  const standardFields = fields?.filter((field) => field.systemKey) ?? []
  const customFields = fields?.filter((field) => !field.systemKey) ?? []
  const openAdd = () => { setError(''); setMode({ kind: 'add' }) }

  function renderGroup(group: GlossaryAttributeDefinition[], standard: boolean) {
    return (
      <section className="glossaryCategoryGroup">
        <h3>{t(standard ? 'glossary.attributes.standardFields' : 'glossary.attributes.customFields')}</h3>
        <div className="glossaryCategoryRows">
          {group.map((field) => (
            <div className="glossaryCategoryManagerRow" key={field.id}>
              <span className="glossaryCategoryManagerIcon">
                <Icon name={standard ? 'notebook-bookmark-light' : 'edit-light'} />
              </span>
              <span className="glossaryCategoryManagerCopy">
                <strong>{label(field)}</strong>
                <small>{t(`glossary.attributes.kinds.${field.kind}`)}</small>
              </span>
              {standard ? (
                <button type="button" className="spaceButton" disabled={disabled} onClick={() => void run(
                  () => attributeRequest<{ field: GlossaryAttributeDefinition }>(
                    `${path}${field.id}/`, 'PATCH', { hidden: !field.hidden },
                  ),
                  replaceField,
                )}>{t(field.hidden ? 'glossary.show' : 'glossary.hide')}</button>
              ) : (
                <button type="button" className="spaceButton" disabled={busy} onClick={() => {
                  setError('')
                  setName(field.name)
                  setMode({ kind: 'edit', field })
                }}>{t('glossary.edit')}</button>
              )}
            </div>
          ))}
          {!standard && group.length === 0 && (
            <p className="glossaryCategoryManagerEmpty">{t('glossary.attributes.noCustomFields')}</p>
          )}
        </div>
      </section>
    )
  }

  const mobileSheetOpen = mobile && mode.kind !== 'list'
  const showingList = mobile || mode.kind === 'list'
  const title = t('glossary.attributes.manageTitle', { name: categoryName })

  function openDelete(field: GlossaryAttributeDefinition) {
    setError('')
    setMode({ kind: 'delete', field })
  }

  function renderDetails(close: () => void) {
    return <>
      {mode.kind === 'add' && <GlossaryAttributeCreateForm path={path} categoryName={categoryName}
        onClose={close} onBusyChange={setBusy} backToValues={!mobile} mobile={mobile}
        onCreated={(field) => setFields((current) => [...(current ?? []), field])} />}
      {mode.kind !== 'add' && (!online || error) && (
        <p className="fieldError" role="alert">{!online ? t('glossary.attributes.offline') : error}</p>
      )}
      {mode.kind === 'edit' && selected && (
        <div className="glossaryAttributeForm">
          <form id={editFormId} className={mobile ? 'dialogField' : 'glossaryAttributeManageRow'} onSubmit={(event) => {
            event.preventDefault()
            if (!name.trim() || name.trim() === selected.name) return
            void run(
              () => attributeRequest<{ field: GlossaryAttributeDefinition }>(`${path}${selected.id}/`, 'PATCH', { name }),
              (result) => {
                replaceField(result)
                if (mobile) close()
              },
            )
          }}>
            {mobile && <label htmlFor={`${editFormId}-name`}>{t('glossary.attributes.fieldName')}</label>}
            <input id={`${editFormId}-name`} value={name} onChange={(event) => setName(event.target.value)} disabled={disabled}
              aria-label={t('glossary.attributes.fieldName')} required maxLength={80} />
            {!mobile && <button type="submit" className="spaceButton glossaryAttributeAction"
              disabled={disabled || !name.trim() || name.trim() === selected.name}>{t('common.save')}</button>}
          </form>
          {(selected.kind === 'choice' || selected.kind === 'multipleChoice') && (
            <section className="glossaryAttributeForm">
              <h3>{t('glossary.attributes.categoryOptions')}</h3>
              {selected.options.map((option) => (
                <OptionForm key={`${option.id}:${option.name}`} option={option} disabled={disabled}
                  onSave={(value) => changeOption(selected, value, option.id)}
                  onDelete={() => changeOption(selected, null, option.id)} />
              ))}
              <OptionForm key={selected.options.length} disabled={disabled} onSave={(value) => changeOption(selected, value)} />
            </section>
          )}
          {mobile && <button type="button" className="spaceButton glossaryAttributeAction danger glossaryAttributeMobileDelete"
            disabled={disabled} onClick={() => openDelete(selected)}>{t('common.delete')}</button>}
          <footer className="standardDialogFooter">
            {!mobile && <button type="button" className="spaceButton dialogCancel glossaryAttributeDiscardAction"
              disabled={disabled} onClick={() => openDelete(selected)}>{t('common.delete')}</button>}
            <button type="button" className="dialogCancel spaceButton" disabled={busy} onClick={close}>
              {t(mobile ? 'common.cancel' : 'common.back')}
            </button>
            {mobile && <button type="submit" form={editFormId} className="spaceButton dialogSubmit"
              disabled={disabled || !name.trim() || name.trim() === selected.name}>{t('common.save')}</button>}
          </footer>
        </div>
      )}
      {mode.kind === 'delete' && selected && (
        <div className="glossaryAttributeForm">
          <p>{t('glossary.attributes.deleteFieldWarning', { name: label(selected) })}</p>
          <footer className="standardDialogFooter">
            <button type="button" className="dialogCancel spaceButton" disabled={busy}
              onClick={() => setMode({ kind: 'edit', field: selected })}>{t('common.cancel')}</button>
            <button type="button" className="dialogSubmit danger spaceButton" disabled={disabled}
              onClick={() => void run(
                () => attributeRequest(`${path}${selected.id}/`, 'DELETE', { confirm: true }),
                () => {
                  setFields((current) => current?.filter((field) => field.id !== selected.id) ?? null)
                  close()
                },
              )}>{t('common.delete')}</button>
          </footer>
        </div>
      )}
    </>
  }

  return <>
    <GlossaryCategoryDialogFrame key={mobile ? 'list' : mode.kind}
      title={!mobile && mode.kind === 'add' ? t('glossary.attributes.addField') : title}
      busy={busy || mobileSheetOpen} onClose={showingList ? onClose : goToList}
      primaryAction={fields && showingList ? {
        label: t('glossary.attributes.addField'),
        icon: <Icon name="add-square-light" />,
        disabled: disabled || mobileSheetOpen,
        onClick: openAdd,
      } : undefined}>
      {(closeDialog) => showingList ? (
        <div className="standardDialogSection glossaryCategoryManager" inert={mobileSheetOpen}>
          {(!online || error) && <p className="fieldError" role="alert">{!online ? t('glossary.attributes.offline') : error}</p>}
          {!fields && online && (error ? (
            <button type="button" className="spaceButton glossaryAttributeAction" onClick={() => {
              setError('')
              setLoadingAttempt((attempt) => attempt + 1)
            }}>{t('glossary.attributes.retry')}</button>
          ) : <TadpoleLoadingState label={t('glossary.attributes.loading')} />)}
          {fields && (
            <>
              {standardFields.length > 0 && renderGroup(standardFields, true)}
              {renderGroup(customFields, false)}
            </>
          )}
          <footer className="standardDialogFooter">
            <button type="button" className="dialogCancel spaceButton" disabled={busy}
              onClick={closeDialog}>{t('common.close')}</button>
            {fields && <button type="button" className="dialogSubmit spaceButton" disabled={disabled}
              onClick={openAdd}>{t('glossary.attributes.addField')}</button>}
          </footer>
        </div>
      ) : (
        <div className="standardDialogSection glossaryAttributeDialogContent">
          {renderDetails(goToList)}
        </div>
      )}
    </GlossaryCategoryDialogFrame>
    {mobileSheetOpen && (
      <GlossaryAttributeMobileSheet busy={busy} onClose={goToList}
        role={mode.kind === 'delete' ? 'alertdialog' : 'dialog'}
        title={t(mode.kind === 'add' ? 'glossary.attributes.addField'
          : mode.kind === 'delete' ? 'glossary.attributes.deleteField' : 'glossary.attributes.editFieldTitle')}>
        {renderDetails}
      </GlossaryAttributeMobileSheet>
    )}
  </>
}
