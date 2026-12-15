import { type CSSProperties, useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ApiError, apiRequest } from '../../api/client'
import { Icon } from '../../icons/Icon'
import type { GlossaryRelation, GlossaryRelationTarget } from '../../types'
import { ActionDialog } from '../shared/ActionDialog'
import { MobileLibraryActionSheet } from '../shared/MobileLibraryActionSheet'
import { useMobileViewport } from '../shared/useMobileViewport'
import { TadpoleLoadingState } from '../shared/TadpoleLoadingState'
import { GlossaryArticleLink } from './GlossaryArticleLink'
import { GlossaryAttributeMobileSheet } from './GlossaryAttributeManager'
import { GlossaryRelationDialog } from './GlossaryRelationDialog'
import type { RelationCategory } from './GlossaryRelationTargetPicker'
import type { GlossaryArticleSummary } from './GlossaryTypes'
import { useGlossaryAttributeOnline } from './useGlossaryAttributeEnvironment'
import './GlossaryArticleRelations.css'

type Props = {
  source: GlossaryRelationTarget
  categories: RelationCategory[]
  articleOptions: GlossaryArticleSummary[]
  manuscriptId: string
  active: boolean
  editable: boolean
  onOpenArticle: (id: string) => void
}

export function GlossaryArticleRelations({ source, categories, articleOptions, manuscriptId, active, editable, onOpenArticle }: Props) {
  const { t, i18n } = useTranslation()
  const articlePreviews = useMemo(
    () => new Map(articleOptions.map((article) => [article.id, article])),
    [articleOptions],
  )
  const online = useGlossaryAttributeOnline()
  const mobile = useMobileViewport()
  const base = '/api/manuscripts/' + manuscriptId + '/glossary/articles/' + source.id + '/'
  const [relations, setRelations] = useState<GlossaryRelation[] | null>(null)
  const [refresh, setRefresh] = useState(0)
  const [error, setError] = useState('')
  const [editing, setEditing] = useState<GlossaryRelation | 'new' | null>(null)
  const [menuId, setMenuId] = useState<string | null>(null)
  const [deleting, setDeleting] = useState<GlossaryRelation | null>(null)
  const [deleteBusy, setDeleteBusy] = useState(false)
  const [deleteError, setDeleteError] = useState('')

  useEffect(() => {
    if (!active || !online) return
    const controller = new AbortController()
    void apiRequest<{ items: GlossaryRelation[] }>(base + 'relations/', { signal: controller.signal }).then(
      (payload) => {
        if (!controller.signal.aborted) {
          setRelations(payload.items)
          setError('')
        }
      },
      (reason: unknown) => {
        if (!controller.signal.aborted) setError(reason instanceof ApiError
            ? t('errors.' + reason.code, { defaultValue: reason.code })
            : t('glossary.relations.loadError'))
      },
    )
    return () => controller.abort()
  }, [active, base, online, refresh, t])

  const collator = new Intl.Collator(i18n.language)
  const rowsByCategory = new Map<string, GlossaryRelation[]>()
  for (const row of relations ?? []) {
    const rows = rowsByCategory.get(row.target.categoryId) ?? []
    rows.push(row)
    rowsByCategory.set(row.target.categoryId, rows)
  }

  const groups = [...rowsByCategory.values()].sort((first, second) => (
    first[0].target.categoryPosition - second[0].target.categoryPosition
  ))

  const menuRelation = relations?.find((row) => row.id === menuId)
  const menuOpen = active && editable && mobile && Boolean(menuRelation)
  const addRelationAction = editable && (
    <button type="button" className="spaceButton glossaryArticleInlineAction"
      disabled={!online} aria-haspopup="dialog" onClick={() => setEditing('new')}>
      <Icon name="add-square-light" />
      {t('glossary.relations.add')}
    </button>
  )

  function askDelete(row: GlossaryRelation) {
    setDeleteError('')
    setDeleting(row)
  }

  async function deleteRelation() {
    if (!deleting || !online || deleteBusy) return
    setDeleteBusy(true)
    setDeleteError('')
    try {
      await apiRequest(base + 'relations/' + deleting.id + '/', {
        method: 'DELETE', body: JSON.stringify({ revision: deleting.revision }),
      })
      setRelations((rows) => rows?.filter((row) => row.id !== deleting.id) ?? null)
      setDeleting(null)
      setRefresh((value) => value + 1)
    } catch (reason) {
      setDeleteError(reason instanceof ApiError
        ? t('errors.' + reason.code, { defaultValue: reason.code })
        : t('glossary.relations.deleteError'))
      setRefresh((value) => value + 1)
    } finally {
      setDeleteBusy(false)
    }
  }

  const deleteContent = deleting && (
    <>
      <p>{t(deleting.reverseType ? 'glossary.relations.deleteShared' : 'glossary.relations.deleteOne', {
        source: source.title, target: deleting.target.title,
      })}</p>
      {deleteError && <p className="glossaryRelationError" role="alert">{deleteError}</p>}
    </>
  )

  function deleteActions(close: () => void) {
    return (
      <footer className="standardDialogFooter">
        <button type="button" className="dialogCancel spaceButton" disabled={deleteBusy}
          onClick={close}>{t('common.cancel')}</button>
        <button type="button" className="dialogSubmit danger spaceButton" disabled={!online || deleteBusy}
          onClick={() => void deleteRelation()}>{t(deleteBusy ? 'account.deleting' : 'common.delete')}</button>
      </footer>
    )
  }

  return (
    <div className="glossaryArticleRelations">
      {groups.length === 0 && addRelationAction && (
        <div className="glossaryRelationGroupHeader">{addRelationAction}</div>
      )}
      {!online && <p role="status">{t('glossary.relations.offline')}</p>}
      {online && error && (
        <div role="alert">
          <p className="glossaryRelationError">{error}</p>
          <button type="button" className="spaceButton glossaryAttributeAction" onClick={() => {
            setError('')
            setRefresh((value) => value + 1)
          }}>{t('glossary.relations.retry')}</button>
        </div>
      )}
      {active && online && !relations && !error && <TadpoleLoadingState label={t('glossary.relations.loading')} />}
      {relations?.length === 0 && <p className="glossaryAttributeEmpty">{t('glossary.relations.empty')}</p>}
      {groups.map((rows, index) => {
        const { categoryId, categoryKey, categoryName } = rows[0].target
        return (
          <section className="glossaryRelationGroup" key={categoryId}>
            <header className="glossaryRelationGroupHeader">
              <h3>{categoryKey ? t('glossary.systemCategories.' + categoryKey + '.name') : categoryName}</h3>
              {index === 0 && addRelationAction}
            </header>
            <ul>
              {rows.toSorted((first, second) => collator.compare(first.target.title, second.target.title)).map((row) => (
                <li className="glossaryRelationRow" key={row.id}
                  style={row.color ? { '--glossary-relation-color': row.color } as CSSProperties : undefined}>
                  <div className="glossaryRelationRowContent">
                    <div className="glossaryRelationRowHeading">
                      <GlossaryArticleLink title={row.target.title} article={articlePreviews.get(row.target.id)}
                        disabled={!online} onOpen={() => onOpenArticle(row.target.id)} />
                      <span className="glossaryRelationType">{row.type.name ?? t('glossary.relations.types.' + row.type.key)}</span>
                    </div>
                    {row.description && <p>{row.description}</p>}
                  </div>
                  {editable && (mobile ? (
                    <button type="button" className="spaceButton glossaryRelationMore"
                      aria-label={t('manuscripts.actionsFor', { title: row.target.title })}
                      aria-haspopup="dialog" aria-expanded={menuOpen && menuId === row.id}
                      disabled={!online} onClick={() => setMenuId(row.id)}>
                      <Icon name="menu-dots-light" />
                    </button>
                  ) : (
                    <>
                      <button type="button" className="spaceButton glossaryAttributeAction glossaryRelationIconAction"
                        aria-label={t('glossary.relations.editFor', { title: row.target.title })}
                        disabled={!online} onClick={() => setEditing(row)}><Icon name="pen-light" /></button>
                      <button type="button" className="spaceButton glossaryAttributeAction glossaryRelationIconAction danger"
                        aria-label={t('glossary.relations.deleteFor', { title: row.target.title })}
                        disabled={!online} onClick={() => askDelete(row)}><Icon name="trash-bin-trash-light" /></button>
                    </>
                  ))}
                </li>
              ))}
            </ul>
          </section>
        )
      })}
      {menuRelation && (
        <MobileLibraryActionSheet open={menuOpen} title={menuRelation.target.title}
          dismissOnSelect onClose={() => setMenuId(null)} actions={[
            {
              key: 'edit', label: t('glossary.relations.edit'), icon: <Icon name="edit-light" />,
              disabled: !online, onSelect: () => setEditing(menuRelation),
            },
            {
              key: 'delete', label: t('glossary.relations.delete'), icon: <Icon name="trash-bin-trash-light" />,
              danger: true, disabled: !online, onSelect: () => askDelete(menuRelation),
            },
          ]} />
      )}
      {editable && active && editing && (
        <GlossaryRelationDialog source={source} categories={categories} base={base} online={online}
          relation={editing === 'new' ? null : editing} onClose={() => {
            setEditing(null)
            setRefresh((value) => value + 1)
          }}
          onSaved={(item) => {
            setRelations((rows) => [...(rows ?? []).filter((row) => row.id !== item.id), item])
          }} />
      )}
      {editable && active && deleting && (mobile ? (
        <GlossaryAttributeMobileSheet role="alertdialog" busy={deleteBusy}
          title={t('glossary.relations.delete')} onClose={() => setDeleting(null)}>
          {(close) => <>{deleteContent}{deleteActions(close)}</>}
        </GlossaryAttributeMobileSheet>
      ) : (
        <ActionDialog variant="structured" role="alertdialog" busy={deleteBusy}
          title={t('glossary.relations.delete')} closeLabel={t('common.close')} onClose={() => setDeleting(null)}>
          <div className="standardDialogSection">
            {deleteContent}
            {deleteActions(() => setDeleting(null))}
          </div>
        </ActionDialog>
      ))}
    </div>
  )
}
