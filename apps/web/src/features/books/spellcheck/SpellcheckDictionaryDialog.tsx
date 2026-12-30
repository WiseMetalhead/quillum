import { type ReactNode, useState } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'

import { Icon } from '../../../icons/Icon'
import { ActionDialog } from '../../shared/ActionDialog'
import { useMobileDialogTransition } from '../../shared/useMobileDialogTransition'
import type { SpellcheckLexicon } from './SpellcheckTypes'
import { useSpellcheckDictionaryWords } from './useSpellcheckDictionaryWords'

type Props = {
  manuscriptId: string
  lexicon: SpellcheckLexicon
  online: boolean
  onChange: (lexicon: SpellcheckLexicon) => void
  onClose: () => void
  onError: (error: string) => void
}

function MobileDictionarySectionDialog({ title, busy, children, onBack }: {
  title: string
  busy: boolean
  children: ReactNode
  onBack: () => void
}) {
  const { t } = useTranslation()
  const { backdropStateClass, close, closing } = useMobileDialogTransition({ onClose: onBack })

  return (
    <ActionDialog
      variant="structured"
      title={title}
      closeLabel={t('common.close')}
      mobileBackLabel={t('common.back')}
      mobileBackAction={close}
      busy={busy || closing}
      className="spellcheckDictionarySectionDialog mobileFullView"
      backdropClassName={`spellcheckDictionarySectionBackdrop mobileFullViewBackdrop ${backdropStateClass}`}
      onClose={close}
    >
      {children}
    </ActionDialog>
  )
}

export function SpellcheckDictionaryDialog({
  manuscriptId,
  lexicon,
  online,
  onChange,
  onClose,
  onError,
}: Props) {
  const { t } = useTranslation()
  const { backdropStateClass, close, closing } = useMobileDialogTransition({ onClose })
  const { word, setWord, busyId, addWord, removeWord } = useSpellcheckDictionaryWords({
    manuscriptId, lexicon, online, onChange, onError,
  })
  const [mobileView, setMobileView] = useState<'overview' | 'custom-words' | 'glossary'>('overview')

  return createPortal(
    <>
      <ActionDialog
        variant="structured"
        title={t('spellcheck.dictionaryTitle')}
        closeLabel={t('common.close')}
        mobileBackLabel={t('common.back')}
        mobileBackAction={close}
        busy={busyId !== null || closing}
        className="spellcheckDictionaryDialog spellcheckDictionaryMobileDialog mobileFullView"
        backdropClassName={`spellcheckDictionaryMobileBackdrop mobileFullViewBackdrop ${backdropStateClass}`}
        escapeAction={mobileView !== 'overview' ? () => undefined : undefined}
        onClose={close}
      >
        <div className="spellcheckDictionaryMobileOverview">
          {!online && <p className="spellcheckOfflineNotice">{t('spellcheck.offlineReadOnly')}</p>}
          <button type="button" className="spellcheckDictionaryMobileLink spaceButton" onClick={() => setMobileView('custom-words')}>
            <span>
              <strong>{t('spellcheck.customWords')}</strong>
              <small>{lexicon.customWords.length}</small>
            </span>
            <Icon name="arrow-right-2" />
          </button>
          <button type="button" className="spellcheckDictionaryMobileLink spaceButton" onClick={() => setMobileView('glossary')}>
            <span>
              <strong>{t('spellcheck.glossaryDictionary')}</strong>
              <small>{lexicon.glossaryTerms.length}</small>
            </span>
            <Icon name="arrow-right-2" />
          </button>
        </div>
      </ActionDialog>

      {mobileView === 'custom-words' && (
        <MobileDictionarySectionDialog
          title={t('spellcheck.customWords')}
          busy={busyId !== null}
          onBack={() => setMobileView('overview')}
        >
          <div className="spellcheckDictionaryMobileSection">
            {!online && <p className="spellcheckOfflineNotice">{t('spellcheck.offlineReadOnly')}</p>}
            <form className="spellcheckMobileAddForm" onSubmit={(event) => void addWord(event)}>
              <label>
                <span>{t('spellcheck.newWord')}</span>
                <input value={word} maxLength={80} disabled={!online || busyId !== null} placeholder={t('spellcheck.newWordPlaceholder')} onChange={(event) => setWord(event.target.value)} />
              </label>
              <button type="submit" className="dialogSubmit spaceButton" disabled={!online || busyId !== null || !word.trim()}>
                {t(busyId === 'add' ? 'spellcheck.adding' : 'common.add')}
              </button>
            </form>
            <div className="spellcheckMobileListDivider" />
            {lexicon.customWords.length ? (
              <ul className="spellcheckMobileFlatList">
                {lexicon.customWords.map((item) => (
                  <li key={item.id}>
                    <span>{item.word}</span>
                    <button
                      type="button"
                      className="spellcheckMobileRemove spaceButton"
                      disabled={!online || busyId !== null}
                      aria-label={t('spellcheck.removeWord', { word: item.word })}
                      title={t('spellcheck.removeWord', { word: item.word })}
                      onClick={() => void removeWord(item)}
                    >
                      <Icon name="trash-bin-trash-light" />
                    </button>
                  </li>
                ))}
              </ul>
            ) : <p className="spellcheckMobileEmpty">{t('spellcheck.noCustomWords')}</p>}
          </div>
        </MobileDictionarySectionDialog>
      )}

      {mobileView === 'glossary' && (
        <MobileDictionarySectionDialog
          title={t('spellcheck.glossaryDictionary')}
          busy={false}
          onBack={() => setMobileView('overview')}
        >
          <div className="spellcheckDictionaryMobileSection">
            <div className="spellcheckMobileListDivider" />
            {lexicon.glossaryTerms.length ? (
              <ul className="spellcheckMobileFlatList glossary">
                {lexicon.glossaryTerms.map((term, index) => <li key={`${term}:${index}`}><span>{term}</span></li>)}
              </ul>
            ) : <p className="spellcheckMobileEmpty">{t('spellcheck.noGlossaryTerms')}</p>}
          </div>
        </MobileDictionarySectionDialog>
      )}
    </>,
    document.body,
  )
}
