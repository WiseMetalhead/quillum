import { forwardRef, useEffect, useId, useImperativeHandle, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { API_BASE, ApiError, apiRequest } from '../../api/client'
import { Icon } from '../../icons/Icon'
import { PrivateImage } from '../shared/PrivateImage'
import { TadpoleLoadingState } from '../shared/TadpoleLoadingState'
import { GlossaryArticleLink } from './GlossaryArticleLink'
import { GlossaryAttributeEditor } from './GlossaryAttributeEditor'
import { useGlossaryAttributeMobile, useGlossaryAttributeOnline } from './useGlossaryAttributeEnvironment'
import { GlossaryAttributeCreateForm, GlossaryAttributeMobileSheet } from './GlossaryAttributeManager'
import { GlossaryAttributeValueDialog } from './GlossaryAttributeValueDialog'
import {
  attributeError,
  attributeInput,
  attributeRequest,
  categoryAttributesPath,
  glossaryAttributesPath,
  isGlossaryAttributeLink,
  type GlossaryAttributeDefinition,
  type GlossaryAttributeField,
  type GlossaryAttributeInput,
  type GlossaryAttributeLink,
  type GlossaryAttributeValue,
  type GlossaryAttributes,
} from './GlossaryAttributeTypes'
import type { GlossaryArticleSummary, GlossaryCategory } from './GlossaryTypes'
import { setGlossaryOverviewCollapsed, useGlossaryOverviewCollapsed } from './useGlossaryOverviewCollapsed'
import './GlossaryAttributes.css'

type Props = {
  articleId: string
  manuscriptId: string
  categoryId: string
  categoryName?: string
  categories?: GlossaryCategory[]
  articleOptions?: GlossaryArticleSummary[]
  editing?: boolean
  definitionsRefresh?: number
  inspector?: boolean
  coverUrl?: string
  synopsis?: string
  onOpenArticle: (id: string) => void
}

export type GlossaryOverviewHandle = {
  hasDraft: () => boolean
  isBusy: () => boolean
  save: () => Promise<boolean>
  discard: () => void
}

type AttributeDraft = Record<string, GlossaryAttributeInput>

function includesAttributes(payload: object): payload is GlossaryAttributes {
  return 'revision' in payload && typeof payload.revision === 'number'
    && 'fields' in payload && Array.isArray(payload.fields)
}

function inputForSave(kind: GlossaryAttributeField['kind'], value: GlossaryAttributeInput): GlossaryAttributeInput {
  if (kind === 'number' && typeof value === 'string') return value === '' ? null : Number(value)
  if (typeof value === 'string' && !value.trim()) return null
  if (Array.isArray(value) && value.length === 0) return null
  if (value && typeof value === 'object' && 'articleId' in value && !value.articleId) return null
  if (value && typeof value === 'object' && 'text' in value && !value.text.trim()) return null
  return value
}

function previewAttributeInput(
  field: GlossaryAttributeField,
  input: GlossaryAttributeInput,
  articles: GlossaryArticleSummary[],
): GlossaryAttributeValue {
  const value = inputForSave(field.kind, input)
  const articleLink = (id: string): GlossaryAttributeLink => ({
    id,
    title: articles.find((article) => article.id === id)?.title ?? id,
  })
  if (value && typeof value === 'object' && 'articleId' in value) {
    return { article: articleLink(value.articleId) }
  }
  if (field.kind === 'article' && typeof value === 'string') return articleLink(value)
  if (field.kind === 'articleList' && Array.isArray(value)) return value.map(articleLink)
  return value
}

function AttributeReadValue({ field, previews, onOpenArticle }: {
  field: GlossaryAttributeField
  previews?: ReadonlyMap<string, GlossaryArticleSummary>
  onOpenArticle?: (id: string) => void
}) {
  const { t, i18n } = useTranslation()
  const { value } = field
  const link = (target: GlossaryAttributeLink) => onOpenArticle ? (
    <GlossaryArticleLink title={target.title} article={previews?.get(target.id)}
      onOpen={() => onOpenArticle(target.id)} />
  ) : <span>{target.title}</span>
  if (value === null) return <span aria-label={t('glossary.attributes.unset')}>—</span>
  if (isGlossaryAttributeLink(value)) return link(value)
  if (Array.isArray(value)) {
    if (field.kind === 'articleList') {
      const targets = value.filter(isGlossaryAttributeLink)
      if (!onOpenArticle) return <>{new Intl.ListFormat(i18n.language).format(targets.map((target) => target.title))}</>
      return <ul className="glossaryAttributeLinks">{targets.map((target) => (
        <li key={target.id}>{link(target)}</li>
      ))}</ul>
    }
    const selected = field.options.filter((option) => (value as string[]).includes(option.id))
    return <>{new Intl.ListFormat(i18n.language).format(selected.map((option) => option.name))}</>
  }
  if (typeof value === 'object') return 'article' in value ? link(value.article) : <>{value.text}</>
  if (typeof value === 'boolean') return <>{t(value ? 'glossary.attributes.yes' : 'glossary.attributes.no')}</>
  if (typeof value === 'number') return <>{new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 20 }).format(value)}</>
  if (field.kind === 'choice') return <>{field.options.find((option) => option.id === value)?.name}</>
  if (field.kind === 'date') {
    return <time dateTime={value}>{new Intl.DateTimeFormat(i18n.language, { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(value))}</time>
  }
  return <>{value}</>
}

export const GlossaryOverview = forwardRef<GlossaryOverviewHandle, Props>(function GlossaryOverview({
  articleId,
  manuscriptId,
  categoryId,
  categoryName = '',
  categories = [],
  articleOptions = [],
  editing = false,
  definitionsRefresh = 0,
  inspector = false,
  coverUrl = '',
  synopsis = '',
  onOpenArticle,
}, ref) {
  const { t } = useTranslation()
  const articlePreviews = useMemo(
    () => new Map(articleOptions.map((article) => [article.id, article])),
    [articleOptions],
  )
  const bodyId = useId()
  const collapsed = useGlossaryOverviewCollapsed()
  const online = useGlossaryAttributeOnline()
  const mobile = useGlossaryAttributeMobile()
  const [data, setData] = useState<GlossaryAttributes | null>(null)
  const [draft, setDraft] = useState<AttributeDraft>({})
  const [addingField, setAddingField] = useState(false)
  const [mobileValueDraft, setMobileValueDraft] = useState<{
    fieldId: string
    input: GlossaryAttributeInput
  } | null>(null)
  const creatingOnDesktop = addingField && !mobile
  const [editorOpen, setEditorOpen] = useState(false)
  const [loadError, setLoadError] = useState('')
  const [saveError, setSaveError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [busy, setBusy] = useState(false)
  const busyRef = useRef(false)
  const editorTriggerRef = useRef<HTMLButtonElement>(null)
  const draftRevision = useRef<number | null>(null)
  const path = glossaryAttributesPath(manuscriptId, articleId)
  const categoryPath = categoryAttributesPath(manuscriptId, categoryId)
  const fields = data?.fields
  const dirty = Object.keys(draft).length > 0

  useEffect(() => {
    if (!online) return
    const request = new AbortController()
    void apiRequest<GlossaryAttributes>(path, { signal: request.signal })
      .then((response) => {
        if (request.signal.aborted) return
        setData((current) => !current || response.revision >= current.revision ? response : current)
        setLoadError('')
      })
      .catch((reason) => { if (!request.signal.aborted) setLoadError(attributeError(reason, t)) })
    return () => request.abort()
  }, [path, online, t, attempt, definitionsRefresh])

  useEffect(() => {
    if (!dirty) {
      draftRevision.current = null
      return
    }
    function confirmLeave(event: BeforeUnloadEvent) {
      event.preventDefault()
      event.returnValue = true
    }
    window.addEventListener('beforeunload', confirmLeave)
    return () => window.removeEventListener('beforeunload', confirmLeave)
  }, [dirty])

  function discard() {
    setSaveError('')
    setDraft({})
  }

  function restoreAttributeFocus(triggerId: string) {
    requestAnimationFrame(() => document.getElementById(triggerId)?.focus({ preventScroll: true }))
  }

  function closeAttributeCreation() {
    setAddingField(false)
    restoreAttributeFocus(`${bodyId}-add-field`)
  }

  function change(field: GlossaryAttributeField, value: GlossaryAttributeInput) {
    const matchesSaved = JSON.stringify(value) === JSON.stringify(attributeInput(field.value))
    if (!matchesSaved && draftRevision.current === null && data) draftRevision.current = data.revision
    setDraft((current) => {
      const next = { ...current, [field.id]: value }
      if (matchesSaved) delete next[field.id]
      return next
    })
  }

  async function save() {
    if (busyRef.current || !data || !online) return false
    const entries = Object.entries(draft)
    if (!entries.length) return true
    const values: AttributeDraft = {}
    for (const [id, input] of entries) {
      const field = data.fields.find((item) => item.id === id)
      if (!field) {
        setSaveError(t('errors.glossary_attribute_unavailable'))
        return false
      }
      const value = inputForSave(field.kind, input)
      if (typeof value === 'number' && (!Number.isFinite(value) || Math.abs(value) > Number.MAX_SAFE_INTEGER)) {
        setSaveError(t('errors.glossary_attribute_invalid_value'))
        return false
      }
      values[id] = value
    }
    busyRef.current = true
    setBusy(true)
    setSaveError('')
    try {
      const result = await attributeRequest<GlossaryAttributes>(path, 'PATCH', {
        revision: draftRevision.current ?? data.revision,
        values,
      })
      draftRevision.current = result.revision
      setData(result)
      setDraft((current) => {
        const saved = { ...current }
        for (const id of Object.keys(values)) delete saved[id]
        return saved
      })
      return true
    } catch (reason) {
      if (reason instanceof ApiError && reason.status === 409 && includesAttributes(reason.details)) {
        draftRevision.current = reason.details.revision
        setData(reason.details)
      }
      setSaveError(attributeError(reason, t))
      return false
    } finally {
      busyRef.current = false
      setBusy(false)
    }
  }

  async function addOption(
    field: GlossaryAttributeField,
    name: string,
    input: GlossaryAttributeInput,
    onChange: (input: GlossaryAttributeInput) => void,
  ) {
    if (busyRef.current || !online) return
    busyRef.current = true
    setBusy(true)
    setSaveError('')
    try {
      const result = await attributeRequest<{ field: GlossaryAttributeDefinition; optionId: string }>(
        `${categoryPath}${field.id}/options/`, 'POST', { name },
      )
      setData((current) => current && {
        ...current,
        fields: current.fields.map((item) => item.id === field.id ? { ...item, options: result.field.options } : item),
      })
      onChange(field.kind === 'multipleChoice' && Array.isArray(input) ? [...input, result.optionId] : (
        field.kind === 'multipleChoice' ? [result.optionId] : result.optionId
      ))
    } catch (reason) {
      setSaveError(attributeError(reason, t))
      throw reason
    } finally {
      busyRef.current = false
      setBusy(false)
    }
  }

  useImperativeHandle(ref, () => ({
    hasDraft: () => dirty,
    isBusy: () => busyRef.current,
    save: () => save(),
    discard: () => discard(),
  }))

  const displayed = fields?.filter((field) => field.value !== null)
  if (inspector && !displayed?.length) return null
  const label = (field: GlossaryAttributeDefinition) => field.systemKey
    ? t(`glossary.attributes.presets.${field.systemKey}`) : field.name
  const fieldInput = (field: GlossaryAttributeField) => draft[field.id] === undefined
    ? attributeInput(field.value) : draft[field.id]
  const selectedArticleOptions = articleOptions.filter((article) => article.id !== articleId)
  const categoryKeys = new Map(categories.map((category) => [category.id, category.systemKey]))
  const renderEditor = (
    field: GlossaryAttributeField,
    input = fieldInput(field),
    onChange = (value: GlossaryAttributeInput) => change(field, value),
  ) => {
    const allowedCategories = field.targetCategoryKeys
    const options = allowedCategories ? selectedArticleOptions.filter((article) => {
      const key = categoryKeys.get(article.categoryId)
      return key && allowedCategories.includes(key)
    }) : selectedArticleOptions

    return <GlossaryAttributeEditor field={field} label={label(field)}
      input={input} disabled={!online || busy} onChange={onChange}
      onAddOption={(name) => addOption(field, name, input, onChange)} articleOptions={options} />
  }

  const presetFields = fields?.filter((field) => field.systemKey) ?? []
  const customFields = fields?.filter((field) => !field.systemKey) ?? []
  const mobileField = mobileValueDraft && fields?.find((field) => field.id === mobileValueDraft.fieldId)
  const renderFieldGroup = (group: GlossaryAttributeField[]) => (
    <div className={mobile ? 'glossaryAttributeMobileRows' : 'glossaryAttributeValueGrid'}>
      {group.map((field) => mobile ? (
        <button key={field.id} id={`${bodyId}-field-${field.id}`} type="button" className="spaceButton glossaryAttributeMobileRow"
          disabled={!online || busy} aria-haspopup="dialog"
          onClick={() => {
            setSaveError('')
            setMobileValueDraft({ fieldId: field.id, input: fieldInput(field) })
          }}>
          <span>
            <strong>{label(field)}</strong>
            <span className="glossaryAttributeMobileRowValue">
              <AttributeReadValue field={{
                ...field,
                value: draft[field.id] === undefined
                  ? field.value : previewAttributeInput(field, draft[field.id], articleOptions),
              }} />
            </span>
          </span>
          <Icon name="edit-light" />
        </button>
      ) : (
        <div className="glossaryAttributeValueField" key={field.id}>
          <span>{label(field)}</span>
          {renderEditor(field)}
        </div>
      ))}
    </div>
  )

  const renderCreateField = (close: () => void) => (
    <GlossaryAttributeCreateForm path={categoryPath} categoryName={categoryName}
      mobile={mobile} disabled={busy} onClose={close} backToValues={!mobile}
      onBusyChange={(pending) => {
        busyRef.current = pending
        setBusy(pending)
      }}
      onCreated={(field) => setData((current) => current && {
        ...current, fields: [...current.fields, { ...field, value: null }],
      })} />
  )

  const hasFields = Boolean(displayed?.length)
  const fieldList = hasFields && (
    <dl className="glossaryOverviewFields">
      {displayed?.map((field) => (
        <div className="glossaryOverviewField" key={field.id}>
          <dt>{label(field)}</dt>
          <dd><AttributeReadValue field={field} previews={articlePreviews} onOpenArticle={onOpenArticle} /></dd>
        </div>
      ))}
    </dl>
  )

  if (inspector) return (
    <section className="glossaryOverview compact">
      <header className="glossaryOverviewHeader">
        <h2 className="glossaryOverviewHeading">{t('glossary.attributes.overview')}</h2>
        <button type="button" className="spaceButton glossaryOverviewToggle"
          onClick={() => setGlossaryOverviewCollapsed(!collapsed)}
          aria-label={t(collapsed ? 'glossary.attributes.expandOverview' : 'glossary.attributes.collapseOverview')}
          aria-expanded={!collapsed} aria-controls={bodyId}>
          <Icon name={collapsed ? 'arrow-down-2' : 'arrow-up-2'} />
        </button>
      </header>
      <div id={bodyId} className={`glossaryOverviewDisclosure${collapsed ? ' collapsed' : ''}`} inert={collapsed}>
        <div className="glossaryOverviewClip">
          <div className="glossaryOverviewContent">{fieldList}</div>
        </div>
      </div>
    </section>
  )

  const hasSynopsis = Boolean(synopsis.trim())
  const showAttributes = !fields || hasFields || editing
  const showSummary = Boolean(coverUrl || showAttributes || hasSynopsis)

  function openAttributeEditor(trigger: HTMLButtonElement, createField = false) {
    editorTriggerRef.current = trigger
    setAddingField(createField)
    setEditorOpen(true)
  }

  return (
    <>
      {showSummary && (
        <div className="glossaryOverviewSummary">
          {coverUrl && <PrivateImage className="glossaryOverviewCover" src={`${API_BASE}${coverUrl}`} alt="" decoding="async" />}
          {showAttributes && (
            <div className="glossaryOverviewAttributes">
              <header className="glossaryOverviewAttributesHeader">
                <h3>{t('glossary.attributes.detailsHeading')}</h3>
                {editing && (
                  <div className="glossaryOverviewActions">
                    {Boolean(fields?.length) && (
                      <button type="button" className="spaceButton glossaryArticleInlineAction"
                        aria-label={t('glossary.attributes.editAttributes')} title={t('glossary.attributes.editAttributes')}
                        aria-haspopup="dialog" disabled={!online || busy}
                        onClick={(event) => openAttributeEditor(event.currentTarget)}>
                        <Icon name="edit-light" />
                      </button>
                    )}
                    <button type="button" className="spaceButton glossaryArticleInlineAction"
                      aria-haspopup="dialog" disabled={!fields || !online || busy}
                      onClick={(event) => openAttributeEditor(event.currentTarget, true)}>
                      <Icon name="add-square-light" />
                      {t('glossary.attributes.addField')}
                    </button>
                  </div>
                )}
              </header>
              {!fields && (loadError || !online ? (
                <div className="glossaryAttributeNotice">
                  <p role="status">{!online ? t('glossary.attributes.offline') : loadError}</p>
                  {online && <button className="spaceButton glossaryAttributeAction" type="button" onClick={() => {
                    setLoadError('')
                    setAttempt((value) => value + 1)
                  }}>{t('glossary.attributes.retry')}</button>}
                </div>
              ) : <TadpoleLoadingState label={t('glossary.attributes.loading')} />)}
              {fieldList}
            </div>
          )}
          {hasSynopsis && (
            <div className="glossaryOverviewSynopsis">
              <h3>{t('glossary.description')}</h3>
              <p>{synopsis}</p>
            </div>
          )}
        </div>
      )}
      {!showSummary && (
        <p className="glossaryAttributeEmpty">{t('glossary.attributes.empty')}</p>
      )}
      {editorOpen && editing && (
        <GlossaryAttributeValueDialog busy={busy} dirty={dirty} online={online} mobile={mobile}
          creating={creatingOnDesktop} onBackFromCreate={closeAttributeCreation}
          sheetOpen={mobile && (addingField || Boolean(mobileField))}
          onClose={() => {
            setEditorOpen(false)
            setAddingField(false)
            setMobileValueDraft(null)
            setSaveError('')
            requestAnimationFrame(() => editorTriggerRef.current?.focus({ preventScroll: true }))
          }}
          onDiscard={discard}
          onSave={save}
          standardFields={presetFields.length > 0 ? renderFieldGroup(presetFields) : undefined}
          customFields={renderFieldGroup(customFields)}
          feedback={(!online || saveError) && (
            <p className="fieldError" role="alert">{!online ? t('glossary.attributes.offline') : saveError}</p>
          )}
          addFieldAction={
            <button type="button" id={`${bodyId}-add-field`}
              className="spaceButton glossaryAttributeAction accent glossaryAttributePrimaryAction" disabled={!online || busy}
              onClick={() => {
                setSaveError('')
                setAddingField(true)
              }} aria-haspopup={mobile ? 'dialog' : undefined}>
              <Icon name="add-square-light" />
              {t('glossary.attributes.addField')}
            </button>
          }
          createField={creatingOnDesktop && renderCreateField(closeAttributeCreation)}
        />
      )}
      {mobile && editorOpen && editing && addingField && (
        <GlossaryAttributeMobileSheet title={t('glossary.attributes.addField')} busy={busy}
          onClose={closeAttributeCreation}>
          {renderCreateField}
        </GlossaryAttributeMobileSheet>
      )}
      {mobile && editorOpen && editing && mobileField && mobileValueDraft && (
        <GlossaryAttributeMobileSheet title={label(mobileField)} busy={busy}
          onClose={() => {
            setMobileValueDraft(null)
            setSaveError('')
            restoreAttributeFocus(`${bodyId}-field-${mobileField.id}`)
          }}>
          {(close) => <form className="glossaryAttributeForm" onSubmit={(event) => {
            event.preventDefault()
            if (!online || busy) return
            change(mobileField, mobileValueDraft.input)
            close()
          }}>
            {renderEditor(mobileField, mobileValueDraft.input, (input) => {
              setMobileValueDraft((current) => current && { ...current, input })
            })}
            {(!online || saveError) && (
              <p role="alert" className="fieldError">{!online ? t('glossary.attributes.offline') : saveError}</p>
            )}
            <footer className="standardDialogFooter">
              <button type="button" className="spaceButton dialogCancel" disabled={busy} onClick={close}>{t('common.cancel')}</button>
              <button type="submit" className="spaceButton dialogSubmit" disabled={!online || busy}>{t('glossary.attributes.applyValue')}</button>
            </footer>
          </form>}
        </GlossaryAttributeMobileSheet>
      )}
    </>
  )
})
