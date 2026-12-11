import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ApiError, apiRequest } from '../../api/client'
import type { GlossaryRelationTarget } from '../../types'
import { CustomSelect } from '../shared/CustomSelect'
import { TadpoleLoadingState } from '../shared/TadpoleLoadingState'
import type { GlossaryCategory } from './GlossaryTypes'

export type RelationCategory = GlossaryCategory & { label: string }

type Result = { items: GlossaryRelationTarget[]; hasMore: boolean }
type Props = {
  base: string
  categories: RelationCategory[]
  target: GlossaryRelationTarget | null
  disabled: boolean
  fixed: boolean
  onTargetChange: (target: GlossaryRelationTarget | null) => void
}

export function GlossaryRelationTargetPicker({ base, categories, target, disabled, fixed, onTargetChange }: Props) {
  const { t } = useTranslation()
  const [category, setCategory] = useState('')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [retry, setRetry] = useState(0)
  const [result, setResult] = useState<Result | null>(null)
  const [error, setError] = useState('')
  const searchRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (target || disabled) return
    const controller = new AbortController()
    const params = new URLSearchParams({ page: String(page) })
    if (category) params.set('categoryId', category)
    if (search.trim()) params.set('search', search.trim())
    const timeout = window.setTimeout(() => {
      void apiRequest<Result>(base + 'relation-targets/?' + params, { signal: controller.signal }).then(
        (results) => { if (!controller.signal.aborted) setResult(results) },
        (reason: unknown) => {
          if (!controller.signal.aborted) setError(reason instanceof ApiError
            ? t('errors.' + reason.code, { defaultValue: reason.code })
            : t('glossary.relations.loadError'))
        },
      )
    }, search ? 180 : 0)
    return () => {
      window.clearTimeout(timeout)
      controller.abort()
    }
  }, [base, category, disabled, page, retry, search, t, target])

  function navigate(nextPage: number) {
    setError('')
    setResult(null)
    setPage(nextPage)
  }

  if (target) {
    return (
      <div className="dialogField">
        <span>{t('glossary.relations.target')}</span>
        <div className="glossaryRelationObject">
          <strong>{target.title}</strong>
          <span>{target.categoryKey ? t('glossary.systemCategories.' + target.categoryKey + '.name') : target.categoryName}</span>
          {!fixed && <button type="button" className="spaceButton glossaryAttributeAction" disabled={disabled}
            onClick={() => { onTargetChange(null); requestAnimationFrame(() => searchRef.current?.focus()) }}>
            {t('glossary.relations.changeTarget')}
          </button>}
        </div>
      </div>
    )
  }

  return (
    <fieldset className="glossaryRelationTargetPicker" disabled={disabled}>
      <legend>{t('glossary.relations.target')}</legend>
      <label className="dialogField">
        <span>{t('glossary.category')}</span>
        <CustomSelect aria-label={t('glossary.category')} value={category} onChange={(event) => {
          const nextCategory = event.target.value
          if (nextCategory === category) return
          setCategory(nextCategory)
          navigate(1)
        }} disabled={disabled}>
          <option value="">{t('glossary.relations.allCategories')}</option>
          {categories.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
        </CustomSelect>
      </label>
      <label className="dialogField">
        <span>{t('glossary.relations.search')}</span>
        <input ref={searchRef} type="search" maxLength={240} value={search} onChange={(event) => {
          const nextSearch = event.target.value
          if (nextSearch === search) return
          setSearch(nextSearch)
          navigate(1)
        }} />
      </label>
      {error ? (
        <div role="alert">
          <p>{error}</p>
          <button type="button" className="spaceButton glossaryAttributeAction" onClick={() => {
            navigate(page)
            setRetry((current) => current + 1)
          }}>{t('glossary.relations.retry')}</button>
        </div>
      ) : result ? (
        <>
          {result.items.length ? (
            <ul className="glossaryRelationCandidates">
              {result.items.map((item) => (
                <li key={item.id}>
                  <button type="button" className="spaceButton" onClick={() => onTargetChange(item)}>
                    <strong>{item.title}</strong>
                    <span>{item.categoryKey ? t('glossary.systemCategories.' + item.categoryKey + '.name') : item.categoryName}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : <p>{t('glossary.relations.noTargets')}</p>}
          {(page > 1 || result.hasMore) && (
            <div className="glossaryRelationPagination">
              <button type="button" className="spaceButton glossaryAttributeAction" disabled={page === 1}
                onClick={() => navigate(page - 1)}>{t('glossary.previous')}</button>
              <button type="button" className="spaceButton glossaryAttributeAction" disabled={!result.hasMore}
                onClick={() => navigate(page + 1)}>{t('glossary.next')}</button>
            </div>
          )}
        </>
      ) : !disabled && <TadpoleLoadingState label={t('glossary.relations.loadingTargets')} />}
    </fieldset>
  )
}
