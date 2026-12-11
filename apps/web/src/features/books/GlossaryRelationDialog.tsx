import { type FormEvent, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ApiError, apiRequest } from '../../api/client'
import { Icon } from '../../icons/Icon'
import type { GlossaryRelation, GlossaryRelationTarget, GlossaryRelationTypes, GlossarySystemRelationType } from '../../types'
import { CustomSelect } from '../shared/CustomSelect'
import { TadpoleLoadingState } from '../shared/TadpoleLoadingState'
import { useMobileViewport } from '../shared/useMobileViewport'
import { GlossaryCategoryDialogFrame } from './GlossaryCategoryDialogFrame'
import { GlossaryRelationMobileField, type GlossaryRelationField } from './GlossaryRelationMobileField'
import { GlossaryRelationTargetPicker, type RelationCategory } from './GlossaryRelationTargetPicker'
import { NoteColorPicker } from './NoteColorPicker'

const NEW_TYPE = 'new'
const GROUPS = ['personal', 'family', 'organization', 'place', 'politics', 'ownership', 'biology', 'general']
const COLOR_PRESETS = {
  red: '#dc2626',
  orange: '#ea580c',
  yellow: '#ca8a04',
  green: '#16a34a',
  teal: '#0d9488',
  blue: '#2563eb',
  purple: '#9333ea',
  gray: '#64748b',
}

type TypeDraft = { key: string; name: string }
type Appearance = { description: string; color: string }

type Props = {
  source: GlossaryRelationTarget
  categories: RelationCategory[]
  base: string
  relation: GlossaryRelation | null
  online: boolean
  onSaved: (item: GlossaryRelation) => void
  onClose: () => void
}

type TypePickerProps = {
  label: string
  catalog: GlossaryRelationTypes
  systemTypes: GlossarySystemRelationType[]
  source: GlossaryRelationTarget
  target: GlossaryRelationTarget
  value: TypeDraft
  onChange: (value: TypeDraft) => void
}

const EMPTY_TYPE = { key: '', name: '' }
const EMPTY_APPEARANCE = { description: '', color: '' }

function customTypesFor(catalog: GlossaryRelationTypes, sourceCategoryId: string, targetCategoryId: string) {
  return catalog.customTypes.filter((item) => (
    item.sourceCategoryId === sourceCategoryId && item.targetCategoryId === targetCategoryId
  ))
}

function RelationTypePicker({ label, catalog, systemTypes, source, target, value, onChange }: TypePickerProps) {
  const { t } = useTranslation()
  const custom = customTypesFor(catalog, source.categoryId, target.categoryId)
  const keepCurrent = assignedType(value) && value.key !== NEW_TYPE
    && !custom.some((item) => item.key === value.key)
    && !systemTypes.some((item) => item.key === value.key)
  const groups = GROUPS.filter((group) => systemTypes.some((item) => item.group === group))
  return (
    <>
      <label className="dialogField">
        <span>{label}</span>
        <CustomSelect aria-label={label} value={value.key} onChange={(event) => {
          const key = event.target.value
          onChange({ key, name: custom.find((item) => item.key === key)?.name ?? '' })
        }}>
          <option value="" disabled>{t('glossary.relations.selectType')}</option>
          {keepCurrent && <option value={value.key}>{value.name || t('glossary.relations.types.' + value.key)}</option>}
          {groups.map((group) => (
            <optgroup key={group} label={t('glossary.relations.groups.' + group)}>
              <option value={'group-' + group} disabled>{t('glossary.relations.groups.' + group)}</option>
              {systemTypes.filter((item) => item.group === group).map((item) => (
                <option key={item.key} value={item.key}>{t('glossary.relations.types.' + item.key)}</option>
              ))}
            </optgroup>
          ))}
          {custom.length > 0 && (
            <optgroup label={t('glossary.relations.customTypes')}>
              <option value="group-custom" disabled>{t('glossary.relations.customTypes')}</option>
              {custom.map((item) => <option key={item.key} value={item.key}>{item.name}</option>)}
            </optgroup>
          )}
          <option value={NEW_TYPE}>{t('glossary.relations.createType')}</option>
        </CustomSelect>
      </label>
      {value.key === NEW_TYPE && (
        <label className="dialogField">
          <span>{t('glossary.relations.typeName')}</span>
          <input required maxLength={80} value={value.name} onChange={(event) => onChange({
            key: NEW_TYPE, name: event.target.value,
          })} />
        </label>
      )}
    </>
  )
}

function RelationDescription({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const { t } = useTranslation()
  return (
    <label className="dialogField">
      <span>{t('glossary.relations.description')}</span>
      <textarea rows={2} maxLength={4000} value={value}
        onChange={(event) => onChange(event.target.value)} />
    </label>
  )
}

function RelationColorPicker({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const { t } = useTranslation()
  return (
    <fieldset className="glossaryRelationColor">
      <legend>{t('glossary.relations.color')}</legend>
      <div className="glossaryRelationPalette">
        {Object.entries(COLOR_PRESETS).map(([name, color]) => (
          <button type="button" className="spaceButton glossaryRelationPreset" key={name}
            aria-label={t('glossary.relations.palette.' + name)} aria-pressed={value === color}
            title={t('glossary.relations.palette.' + name)} onClick={() => onChange(color)}>
            <span style={{ backgroundColor: color }} />
          </button>
        ))}
      </div>
      <NoteColorPicker inline dialogLabel={t('glossary.relations.customColor')}
        value={value} onChange={onChange} />
      {value && (
        <button type="button" className="spaceButton glossaryAttributeAction" onClick={() => onChange('')}>
          {t('glossary.relations.clearColor')}
        </button>
      )}
    </fieldset>
  )
}

type PreviewEdgeProps = {
  label: string
  color: string
  direction: 'forward' | 'reverse' | 'both'
}

function PreviewEdge({ label, color, direction }: PreviewEdgeProps) {
  const { t } = useTranslation()
  const directionLabel = direction === 'reverse' ? 'reverseType' : direction === 'both' ? 'shared' : 'type'
  return (
    <div className="glossaryRelationPreviewEdge" data-direction={direction}>
      <span className="glossaryRelationPreviewEdgeLabel" title={label}>{label}</span>
      <span className="glossaryRelationPreviewArrow" style={{ color: color || undefined }}
        role="img" aria-label={t('glossary.relations.' + directionLabel)} />
    </div>
  )
}

function colorSwatch(color: string) {
  return color
    ? <span className="glossaryRelationSwatch glossaryRelationMobileColorSwatch"
        style={{ backgroundColor: color }} aria-hidden="true" />
    : undefined
}

function typePayload(value: TypeDraft) {
  return value.key === NEW_TYPE ? { name: value.name.trim() } : { key: value.key }
}

function assignedType(value: TypeDraft) {
  return Boolean(value.key && (value.key !== NEW_TYPE || value.name.trim()))
}

export function GlossaryRelationDialog({ source, categories, base, relation, online, onSaved, onClose }: Props) {
  const { t } = useTranslation()
  const mobile = useMobileViewport()
  const [mobileField, setMobileField] = useState<string | null>(null)
  const [target, setTarget] = useState<GlossaryRelationTarget | null>(relation?.target ?? null)
  const [choosingTarget, setChoosingTarget] = useState(false)
  const [catalog, setCatalog] = useState<GlossaryRelationTypes | null>(null)
  const [catalogError, setCatalogError] = useState('')
  const [catalogRetry, setCatalogRetry] = useState(0)
  const [type, setType] = useState<TypeDraft>(relation ? { ...relation.type, name: relation.type.name ?? '' } : EMPTY_TYPE)
  const [reverseType, setReverseType] = useState<TypeDraft>(relation?.reverseType
    ? { ...relation.reverseType, name: relation.reverseType.name ?? '' }
    : EMPTY_TYPE)
  const [reverse, setReverse] = useState(Boolean(relation?.reverseType))
  const [reverseCustomized, setReverseCustomized] = useState(false)
  const [independent, setIndependent] = useState(false)
  const [appearance, setAppearance] = useState<Appearance>(relation ?? EMPTY_APPEARANCE)
  const [reverseAppearance, setReverseAppearance] = useState<Appearance>({
    description: '', color: relation?.reverseColor ?? '',
  })
  const [previewVisible, setPreviewVisible] = useState(Boolean(relation))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const formRef = useRef<HTMLFormElement>(null)
  const initialFocusRef = useRef<HTMLDivElement>(null)
  const previousFocus = useRef(document.activeElement)
  const symmetric = reverse && !independent && assignedType(type) && assignedType(reverseType)
    && (type.key === NEW_TYPE || reverseType.key === NEW_TYPE
      ? type.key === reverseType.key && source.categoryId === target?.categoryId && type.name.trim() === reverseType.name.trim()
      : type.key === reverseType.key)
  const sheetOpen = mobile && mobileField !== null
  const pickingTarget = mobile && choosingTarget
  const originalTargetId = relation?.target.id
  const canSave = Boolean(
    online && !sheetOpen && !pickingTarget && target && catalog
    && assignedType(type) && (!reverse || assignedType(reverseType)),
  )
  const fieldsClass = mobile
    ? 'glossaryRelationFields glossaryAttributeMobileRows glossaryRelationMobileRows'
    : 'glossaryRelationFields'
  const modeLabel = t('glossary.relations.reverseMode')
  const descriptionLabel = t('glossary.relations.description')
  const colorLabel = t('glossary.relations.color')

  useEffect(() => {
    const focus = previousFocus.current
    return () => { if (focus instanceof HTMLElement) focus.focus({ preventScroll: true }) }
  }, [])

  useEffect(() => {
    if (!target || !online) return
    const controller = new AbortController()
    void apiRequest<GlossaryRelationTypes>(base + 'relation-types/?targetId=' + target.id, { signal: controller.signal }).then(
      (payload) => {
        if (!controller.signal.aborted) {
          setCatalog(payload)
          setCatalogError('')
          if (originalTargetId && target.id !== originalTargetId) {
            const forward = [...payload.systemTypes, ...customTypesFor(payload, source.categoryId, target.categoryId)]
            const backward = [...payload.reverseSystemTypes, ...customTypesFor(payload, target.categoryId, source.categoryId)]
            setType((value) => value.key === NEW_TYPE || forward.some((item) => item.key === value.key)
              ? value : EMPTY_TYPE)
            setReverseType((value) => value.key === NEW_TYPE || backward.some((item) => item.key === value.key)
              ? value : EMPTY_TYPE)
          }
        }
      },
      (reason: unknown) => {
        if (!controller.signal.aborted) setCatalogError(reason instanceof ApiError
            ? t('errors.' + reason.code, { defaultValue: reason.code })
            : t('glossary.relations.loadError'))
      },
    )
    return () => controller.abort()
  }, [base, catalogRetry, online, originalTargetId, source.categoryId, t, target])

  function changeTarget(nextTarget: GlossaryRelationTarget | null) {
    if (relation && !nextTarget) {
      setChoosingTarget(true)
      return
    }
    setChoosingTarget(false)
    if (nextTarget?.id === target?.id) return
    setCatalog(null)
    setCatalogError('')
    setTarget(nextTarget)
    setError('')
    if (relation) return
    setType(EMPTY_TYPE)
    setReverseType(EMPTY_TYPE)
    setReverse(false)
    setReverseCustomized(false)
    setIndependent(false)
    setReverseAppearance(EMPTY_APPEARANCE)
  }

  function changeType(value: TypeDraft) {
    const systemType = catalog?.systemTypes.find((item) => item.key === value.key)
    setType(value)
    if (assignedType(value)) setPreviewVisible(true)
    if (independent) return
    const inverse = systemType?.inverse
    if (!relation && !reverseCustomized) {
      setReverse(Boolean(systemType?.autoReverse))
      setReverseType(systemType?.autoReverse && inverse ? { key: inverse, name: '' } : EMPTY_TYPE)
    } else if (reverse && inverse) {
      setReverseType({ key: inverse, name: '' })
    }
  }

  function changeReverseType(value: TypeDraft) {
    setReverseType(value)
    setReverseCustomized(true)
    const inverse = catalog?.reverseSystemTypes.find((item) => item.key === value.key)?.inverse
    if (!independent && inverse) {
      setType({ key: inverse, name: '' })
      setPreviewVisible(true)
    }
  }

  function toggleReverse(enabled: boolean) {
    setReverse(enabled)
    setReverseCustomized(true)
    if (!enabled || independent) return
    const systemType = catalog?.systemTypes.find((item) => item.key === type.key)
    if (!relation && !reverseType.key && systemType?.group === 'personal' && !systemType.autoReverse) {
      setIndependent(true)
    } else if (systemType?.inverse) {
      setReverseType({ key: systemType.inverse, name: '' })
    }
  }

  function changeReverseMode(nextIndependent: boolean) {
    if (nextIndependent === independent) return
    setIndependent(nextIndependent)
    setReverseCustomized(true)
    const inverse = catalog?.systemTypes.find((item) => item.key === type.key)?.inverse
    if (!nextIndependent && inverse) {
      setReverseType({ key: inverse, name: '' })
    } else if (nextIndependent && inverse === reverseType.key) {
      setReverseType(EMPTY_TYPE)
    }
  }

  function typeLabel(value: TypeDraft) {
    return value.name || (value.key === NEW_TYPE || !value.key ? '' : t('glossary.relations.types.' + value.key))
  }

  function renderField<T>(id: string, field: GlossaryRelationField<T>) {
    if (!mobile) return field.render(field.value, field.onApply)
    return (
      <GlossaryRelationMobileField {...field} open={mobileField === id} disabled={busy || !online}
        onOpen={() => setMobileField(id)} onClose={() => setMobileField(null)} />
    )
  }

  async function submit(event: FormEvent<HTMLFormElement>, close: () => void) {
    event.preventDefault()
    if (!canSave || !target || busy) return
    setBusy(true)
    setError('')
    const draft = {
      description: appearance.description,
      color: appearance.color,
      type: typePayload(type),
      reverseType: reverse ? typePayload(reverseType) : null,
      ...(reverse && !independent && !symmetric ? { reverseColor: reverseAppearance.color } : {}),
    }
    try {
      const { item } = await apiRequest<{ item: GlossaryRelation }>(
        base + 'relations/' + (relation ? relation.id + '/' : ''),
        {
          method: relation ? 'PATCH' : 'POST',
          body: JSON.stringify(relation
            ? { ...draft, revision: relation.revision, ...(target.id !== originalTargetId ? { targetId: target.id } : {}) }
            : { ...draft, targetId: target.id, ...(reverse && independent ? { independent: reverseAppearance } : {}) }),
        },
      )
      onSaved(item)
      close()
    } catch (reason) {
      setError(reason instanceof ApiError
        ? t('errors.' + reason.code, { defaultValue: reason.code })
        : t('glossary.relations.saveError'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <GlossaryCategoryDialogFrame title={t(relation ? 'glossary.relations.edit' : 'glossary.relations.add')}
      className="glossaryRelationDialog" busy={busy || sheetOpen} onClose={onClose} initialFocusRef={initialFocusRef}
      shouldCloseOnEscape={() => !formRef.current?.querySelector('[aria-expanded="true"]')}
      primaryAction={mobile ? {
        label: t('common.save'),
        icon: <Icon name="diskette-light" />,
        disabled: !canSave,
        onClick: () => formRef.current?.requestSubmit(),
      } : undefined}>
      {(close) => (
        <form ref={formRef} className="standardForm glossaryRelationForm"
          onSubmit={(event) => void submit(event, close)}>
          <div className="glossaryRelationFormBody" inert={sheetOpen}>
            <div className="dialogField" ref={initialFocusRef} tabIndex={-1}>
              <span>{t('glossary.relations.source')}</span>
              <div className="glossaryRelationObject">
                <strong>{source.title}</strong>
                <span>{categories.find((category) => category.id === source.categoryId)?.label}</span>
              </div>
            </div>
            <GlossaryRelationTargetPicker base={base} categories={categories} target={pickingTarget ? null : target}
              disabled={busy || !online} fixed={!mobile && Boolean(relation)} onTargetChange={changeTarget} />
            {pickingTarget && (
              <button type="button" className="spaceButton glossaryAttributeAction glossaryRelationKeepTarget"
                disabled={busy} onClick={() => setChoosingTarget(false)}>{t('common.cancel')}</button>
            )}
            {!online && <p role="status">{t('glossary.relations.offline')}</p>}
            {!pickingTarget && target && online && !catalog && (catalogError ? (
              <div role="alert">
                <p>{catalogError}</p>
                <button type="button" className="spaceButton glossaryAttributeAction" onClick={() => {
                  setCatalogError('')
                  setCatalogRetry((value) => value + 1)
                }}>{t('glossary.relations.retry')}</button>
              </div>
            ) : <TadpoleLoadingState label={t('glossary.relations.loadingTypes')} />)}
            {!pickingTarget && target && catalog && (
              <fieldset className={fieldsClass} disabled={busy || !online}>
                {renderField('type', {
                  label: t('glossary.relations.type'),
                  summary: typeLabel(type),
                  value: type,
                  onApply: changeType,
                  render: (value, onChange) => <RelationTypePicker label={t('glossary.relations.type')}
                    catalog={catalog} systemTypes={catalog.systemTypes} source={source} target={target}
                    value={value} onChange={onChange} />,
                  canApply: assignedType,
                })}
                {renderField('color', {
                  label: colorLabel,
                  summary: colorSwatch(appearance.color),
                  value: appearance.color,
                  onApply: (color) => setAppearance({ ...appearance, color }),
                  render: (value, onChange) => <RelationColorPicker value={value} onChange={onChange} />,
                })}
                <label className="glossaryRelationReverseToggle">
                  <input type="checkbox" checked={reverse} onChange={(event) => toggleReverse(event.target.checked)} />
                  <span>{t('glossary.relations.addReverse')}</span>
                </label>
                {reverse && (
                  <fieldset className={fieldsClass + ' glossaryRelationReverse'}>
                    <legend>{t('glossary.relations.reverseDirection')}</legend>
                    {!relation && renderField('mode', {
                      label: modeLabel,
                      summary: t(independent ? 'glossary.relations.independent' : 'glossary.relations.shared'),
                      value: independent,
                      onApply: changeReverseMode,
                      render: (value, onChange) => (
                        <label className="dialogField">
                          <span>{modeLabel}</span>
                          <CustomSelect aria-label={modeLabel} value={value ? 'independent' : 'shared'}
                            onChange={(event) => onChange(event.target.value === 'independent')}>
                            <option value="shared">{t('glossary.relations.shared')}</option>
                            <option value="independent">{t('glossary.relations.independent')}</option>
                          </CustomSelect>
                        </label>
                      ),
                    })}
                    {renderField('reverseType', {
                      label: t('glossary.relations.reverseType'),
                      summary: typeLabel(reverseType),
                      value: reverseType,
                      onApply: changeReverseType,
                      render: (value, onChange) => (
                        <RelationTypePicker label={t('glossary.relations.reverseType')} catalog={catalog}
                          systemTypes={catalog.reverseSystemTypes} source={target} target={source}
                          value={value} onChange={onChange} />
                      ),
                      canApply: assignedType,
                    })}
                    {independent && renderField('reverseDescription', {
                      label: descriptionLabel,
                      summary: reverseAppearance.description,
                      value: reverseAppearance.description,
                      onApply: (description) => setReverseAppearance({ ...reverseAppearance, description }),
                      render: (value, onChange) => <RelationDescription value={value} onChange={onChange} />,
                    })}
                    {!symmetric && renderField('reverseColor', {
                      label: colorLabel,
                      summary: colorSwatch(reverseAppearance.color),
                      value: reverseAppearance.color,
                      onApply: (color) => setReverseAppearance({ ...reverseAppearance, color }),
                      render: (value, onChange) => <RelationColorPicker value={value} onChange={onChange} />,
                    })}
                  </fieldset>
                )}
                {relation?.reverseType && !reverse && (
                  <p role="status">{t('glossary.relations.removeReverse', { target: target.title })}</p>
                )}
                {renderField('description', {
                  label: descriptionLabel,
                  summary: appearance.description,
                  value: appearance.description,
                  onApply: (description) => setAppearance({ ...appearance, description }),
                  render: (value, onChange) => <RelationDescription value={value} onChange={onChange} />,
                })}
              </fieldset>
            )}
          </div>
          {(!mobile || previewVisible || error) && (
            <div className="glossaryRelationFixed">
              {previewVisible && (
                <section className="glossaryRelationPreview" aria-label={t('glossary.relations.preview')}>
                  <span>{t('glossary.relations.preview')}</span>
                  <div className="glossaryRelationPreviewDiagram">
                    <strong title={source.title}>{source.title}</strong>
                    <div className="glossaryRelationPreviewEdges">
                      <PreviewEdge label={typeLabel(type) || t('glossary.relations.selectType')}
                        color={appearance.color} direction={symmetric ? 'both' : 'forward'} />
                      {target && reverse && !symmetric && (
                        <PreviewEdge label={typeLabel(reverseType) || t('glossary.relations.selectType')}
                          color={reverseAppearance.color} direction="reverse" />
                      )}
                    </div>
                    <strong title={target?.title}>{target?.title ?? t('glossary.relations.target')}</strong>
                  </div>
                </section>
              )}
              {error && <p role="alert" className="glossaryRelationError">{error}</p>}
              {!mobile && (
                <footer className="standardDialogFooter">
                  <button type="button" className="dialogCancel spaceButton" disabled={busy} onClick={close}>{t('common.cancel')}</button>
                  <button type="submit" className="dialogSubmit spaceButton" disabled={!canSave || busy}>{t(busy ? 'common.saving' : 'common.save')}</button>
                </footer>
              )}
            </div>
          )}
        </form>
      )}
    </GlossaryCategoryDialogFrame>
  )
}
