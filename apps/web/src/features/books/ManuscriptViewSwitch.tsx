import { useTranslation } from 'react-i18next'
import { Icon } from '../../icons/Icon'
import type { ManuscriptView } from './useManuscriptView'
import './ManuscriptListView.css'

export function ManuscriptViewSwitch({ view, onChange, tabIndex }: {
  view: ManuscriptView
  onChange: (view: ManuscriptView) => void
  tabIndex?: number
}) {
  const { t } = useTranslation()

  return (
    <div className="manuscriptViewSwitch" role="group" aria-label={t('manuscripts.viewMode.label')}>
      <button
        type="button"
        className="booksButton"
        aria-label={t('manuscripts.viewMode.cards')}
        title={t('manuscripts.viewMode.cards')}
        aria-pressed={view === 'cards'}
        tabIndex={tabIndex}
        onClick={() => onChange('cards')}
      >
        <Icon name="mingcute-layout-grid-line" />
      </button>
      <button
        type="button"
        className="booksButton"
        aria-label={t('manuscripts.viewMode.list')}
        title={t('manuscripts.viewMode.list')}
        aria-pressed={view === 'list'}
        tabIndex={tabIndex}
        onClick={() => onChange('list')}
      >
        <Icon name="mingcute-list-ordered-line" />
      </button>
    </div>
  )
}
