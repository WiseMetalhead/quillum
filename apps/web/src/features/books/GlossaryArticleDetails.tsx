import { type KeyboardEvent, type ReactNode, useId, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { Icon } from '../../icons/Icon'
import { GlossaryArticleAliases } from './GlossaryArticleAliases'
import { GlossaryArticleMediaGallery } from './GlossaryArticleMediaGallery'
import type { GlossaryArticle, GlossaryArticleAlias } from './GlossaryTypes'
import { setGlossaryOverviewCollapsed, useGlossaryOverviewCollapsed } from './useGlossaryOverviewCollapsed'
import './GlossaryArticleDetails.css'

const tabs = [
  { id: 'overview', label: 'glossary.attributes.overview' },
  { id: 'media', label: 'glossary.media' },
  { id: 'aliases', label: 'glossary.aliases' },
] as const

export type GlossaryArticleTab = (typeof tabs)[number]['id']

type Props = {
  article: GlossaryArticle
  manuscriptId: string
  tab: GlossaryArticleTab
  onTabChange: (tab: GlossaryArticleTab) => void
  onAliasesChange: (aliases: GlossaryArticleAlias[]) => void
  onError: (error: string) => void
  children: ReactNode
}

export function GlossaryArticleDetails({
  article, manuscriptId, tab, onTabChange, onAliasesChange, onError, children,
}: Props) {
  const { t } = useTranslation()
  const id = useId()
  const collapsed = useGlossaryOverviewCollapsed()
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([])
  const selectedIndex = tabs.findIndex((item) => item.id === tab)

  function activateTab(nextTab: GlossaryArticleTab) {
    onTabChange(nextTab)
    setGlossaryOverviewCollapsed(false)
  }

  function moveTabFocus(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    let next: number
    switch (event.key) {
      case 'ArrowLeft': next = (index + tabs.length - 1) % tabs.length; break
      case 'ArrowRight': next = (index + 1) % tabs.length; break
      case 'Home': next = 0; break
      case 'End': next = tabs.length - 1; break
      default: return
    }
    event.preventDefault()
    onTabChange(tabs[next].id)
    tabRefs.current[next]?.focus()
  }

  const panels = {
    overview: children,
    media: (
      <GlossaryArticleMediaGallery article={article} manuscriptId={manuscriptId} active={!collapsed && tab === 'media'} />
    ),
    aliases: (
      <GlossaryArticleAliases articleId={article.id} aliases={article.aliases} manuscriptId={manuscriptId}
        onAliasesChange={onAliasesChange} onError={onError} />
    ),
  }

  return (
    <section className="glossaryOverview glossaryArticleDetails">
      <header className="glossaryOverviewHeader">
        <div className="glossaryArticleTabs" role="tablist" aria-label={t('glossary.articleDetails')}
          data-tab={tab} data-expanded={!collapsed}>
          {tabs.map(({ id: tabId, label }, index) => (
            <button type="button" className="spaceButton" role="tab" key={tabId}
              ref={(node) => { tabRefs.current[index] = node }}
              id={`${id}-tab-${tabId}`} aria-controls={`${id}-panel-${tabId}`}
              aria-selected={tabId === tab} tabIndex={index === selectedIndex ? 0 : -1}
              onClick={() => activateTab(tabId)} onKeyDown={(event) => moveTabFocus(event, index)}>
              {t(label)}
            </button>
          ))}
          <span className="glossaryArticleTabIndicator" aria-hidden="true" />
        </div>
        <button type="button" className="spaceButton glossaryOverviewToggle"
          onClick={() => setGlossaryOverviewCollapsed(!collapsed)}
          aria-label={t(collapsed ? 'glossary.expandArticleDetails' : 'glossary.collapseArticleDetails')}
          aria-expanded={!collapsed} aria-controls={`${id}-body`}>
          <Icon name={collapsed ? 'arrow-down-2' : 'arrow-up-2'} />
        </button>
      </header>
      <div id={`${id}-body`} className={`glossaryOverviewDisclosure${collapsed ? ' collapsed' : ''}`} inert={collapsed}>
        <div className="glossaryOverviewClip">
          <div className="glossaryOverviewContent">
            {tabs.map(({ id: tabId }) => (
              <div role="tabpanel" key={tabId} id={`${id}-panel-${tabId}`}
                aria-labelledby={`${id}-tab-${tabId}`} hidden={tabId !== tab} tabIndex={0}>
                {panels[tabId]}
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  )
}
