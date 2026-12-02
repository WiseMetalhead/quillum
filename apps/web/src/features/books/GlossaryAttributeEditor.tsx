import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Icon } from '../../icons/Icon'
import { CustomSelect } from '../shared/CustomSelect'
import type { GlossaryArticleSummary } from './GlossaryTypes'
import { isGlossaryAttributeLink, type GlossaryAttributeField, type GlossaryAttributeInput } from './GlossaryAttributeTypes'

type EditorProps = {
  field: GlossaryAttributeField
  label: string
  input: GlossaryAttributeInput
  disabled: boolean
  onChange: (input: GlossaryAttributeInput) => void
  onAddOption: (name: string) => Promise<void>
  articleOptions: GlossaryArticleSummary[]
  raceCategoryId: string | null
}

function AttributeArticlePicker({ label, input, onChange, articleOptions, disabled, field }: EditorProps) {
  const { t, i18n } = useTranslation()
  const [query, setQuery] = useState('')
  const [choosing, setChoosing] = useState(false)
  const multiple = field.kind === 'articleList'
  const selectedIds = typeof input === 'string' ? [input]
    : Array.isArray(input) ? input
    : input && typeof input === 'object' && 'articleId' in input ? [input.articleId]
    : []
  const initialItems = Array.isArray(field.value) ? field.value
    : field.value && typeof field.value === 'object' && 'article' in field.value ? [field.value.article]
    : [field.value]
  const titleOf = (id: string) => articleOptions.find((article) => article.id === id)?.title
    ?? initialItems.filter(isGlossaryAttributeLink).find((item) => item.id === id)?.title
    ?? id
  const filter = query.trim().toLocaleLowerCase(i18n.language)
  const matches = articleOptions.filter((article) => (
    !selectedIds.includes(article.id) && article.title.toLocaleLowerCase(i18n.language).includes(filter)
  )).slice(0, 8)
  const setSelection = (ids: string[]) => onChange(
    multiple ? ids
      : ids.length === 0 ? (field.kind === 'textOrArticle' ? { articleId: '' } : null)
      : field.kind === 'textOrArticle' ? { articleId: ids[0] } : ids[0],
  )
  return (
    <div className="glossaryAttributePicker" onBlur={(event) => {
      if (!event.currentTarget.contains(event.relatedTarget)) setChoosing(false)
    }}>
      {selectedIds.filter(Boolean).length > 0 && (
        <ul className="glossaryAttributeSelected">
          {selectedIds.filter(Boolean).map((id) => (
            <li key={id}>
              <span>{titleOf(id)}</span>
              <button type="button" className="spaceButton glossaryAttributeRemoveSelection" disabled={disabled}
                aria-label={t('glossary.attributes.removeSelection', { name: titleOf(id) })}
                onClick={() => setSelection(selectedIds.filter((item) => item !== id))}>
                <Icon name="trash-bin-trash-light" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <input type="search" value={query} disabled={disabled} aria-label={label}
        placeholder={t('glossary.attributes.searchArticles')}
        onFocus={() => setChoosing(true)} onChange={(event) => setQuery(event.target.value)} />
      {choosing && !disabled && (
        <div className="glossaryAttributeResults">
          {matches.length ? matches.map((article) => (
            <button type="button" className="spaceButton glossaryAttributeAction" key={article.id} onClick={() => {
              setSelection(multiple ? [...selectedIds, article.id] : [article.id])
              setQuery('')
              setChoosing(false)
            }}>{article.title}</button>
          )) : <small>{t('glossary.attributes.noArticles')}</small>}
        </div>
      )}
    </div>
  )
}

function AttributeOptionsEditor({ field, label, input, disabled, onChange, onAddOption }: EditorProps) {
  const { t } = useTranslation()
  const [adding, setAdding] = useState(false)
  const [name, setName] = useState('')
  const ids = Array.isArray(input) ? input : []
  return (
    <div className="glossaryAttributePicker">
      {field.kind === 'choice' ? (
        <CustomSelect aria-label={label} disabled={disabled}
          value={typeof input === 'string' ? input : ''}
          onChange={(event) => onChange(event.target.value || null)}>
          <option value="">{t('glossary.attributes.unset')}</option>
          {field.options.map((option) => <option key={option.id} value={option.id}>{option.name}</option>)}
        </CustomSelect>
      ) : field.options.length > 0 && (
        <div className="glossaryAttributeChecks" role="group" aria-label={label}>
          {field.options.map((option) => (
            <label key={option.id}>
              <input type="checkbox" checked={ids.includes(option.id)} disabled={disabled}
                onChange={(event) => onChange(event.target.checked
                  ? [...ids, option.id] : ids.filter((id) => id !== option.id))} />
              <span>{option.name}</span>
            </label>
          ))}
        </div>
      )}
      {adding ? (
        <div className="glossaryAttributeOptionEntry">
          <input value={name} onChange={(event) => setName(event.target.value)} maxLength={120}
            disabled={disabled} autoFocus aria-label={t('glossary.attributes.optionName')}
            onKeyDown={(event) => {
              if (event.key === 'Enter') event.preventDefault()
            }} />
          <button type="button" className="spaceButton glossaryAttributeAction" disabled={disabled || !name.trim()} onClick={async () => {
            try {
              await onAddOption(name)
              setName('')
              setAdding(false)
            } catch {
              // The enclosing form announces the error and keeps the entry.
            }
          }}>{t('glossary.attributes.addCategoryOption')}</button>
          <button type="button" className="spaceButton glossaryAttributeAction" disabled={disabled} onClick={() => setAdding(false)}>
            {t('common.cancel')}
          </button>
        </div>
      ) : (
        <button type="button" className="spaceButton glossaryAttributeAction accent" disabled={disabled}
          onClick={() => setAdding(true)}>{t('glossary.attributes.addOption')}</button>
      )}
    </div>
  )
}

export function GlossaryAttributeEditor(props: EditorProps) {
  const { field, label, input, disabled, onChange, raceCategoryId, articleOptions } = props
  const { t } = useTranslation()
  const inputId = useId()
  if (field.kind === 'textOrArticle') {
    const linkMode = Boolean(input && typeof input === 'object' && 'articleId' in input)
    return (
      <div className="glossaryAttributePicker">
        <CustomSelect aria-label={t('glossary.attributes.raceInputType')} disabled={disabled}
          value={linkMode ? 'article' : 'text'}
          onChange={(event) => onChange(event.target.value === 'article' ? { articleId: '' } : { text: '' })}>
          <option value="text">{t('glossary.attributes.kinds.text')}</option>
          <option value="article">{t('glossary.attributes.kinds.article')}</option>
        </CustomSelect>
        {linkMode ? (
          <AttributeArticlePicker {...props} articleOptions={articleOptions.filter((article) => article.categoryId === raceCategoryId)} />
        ) : (
          <input aria-label={label} value={input && typeof input === 'object' && 'text' in input ? input.text : ''}
            maxLength={2000} disabled={disabled} onChange={(event) => onChange({ text: event.target.value })} />
        )}
      </div>
    )
  }
  if (field.kind === 'article' || field.kind === 'articleList') return <AttributeArticlePicker {...props} />
  if (field.kind === 'choice' || field.kind === 'multipleChoice') return <AttributeOptionsEditor {...props} />
  if (field.kind === 'boolean') {
    return (
      <CustomSelect aria-label={label} disabled={disabled} value={input === null ? '' : String(input)}
        onChange={(event) => onChange(event.target.value === '' ? null : event.target.value === 'true')}>
        <option value="">{t('glossary.attributes.unset')}</option>
        <option value="true">{t('glossary.attributes.yes')}</option>
        <option value="false">{t('glossary.attributes.no')}</option>
      </CustomSelect>
    )
  }
  return field.kind === 'text' ? (
    <textarea id={inputId} aria-label={label} rows={1} maxLength={2000} disabled={disabled}
      value={typeof input === 'string' ? input : ''} onChange={(event) => onChange(event.target.value)} />
  ) : (
    <input id={inputId} type={field.kind} step={field.kind === 'number' ? 'any' : undefined}
      aria-label={label} disabled={disabled} value={typeof input === 'number' || typeof input === 'string' ? input : ''}
      onChange={(event) => onChange(event.target.value)} />
  )
}
