import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import type { SpellcheckDictionary } from '../EditorPreferences'
import type { SpellcheckLexicon } from './SpellcheckTypes'
import type { useSpellcheckDictionaryWords } from './useSpellcheckDictionaryWords'

type Props = {
  lexicon: SpellcheckLexicon
  dictionary: SpellcheckDictionary
  online: boolean
  words: ReturnType<typeof useSpellcheckDictionaryWords>
}

export function SpellcheckDictionaryPanel({ lexicon, dictionary, online, words }: Props) {
  const { t } = useTranslation()
  const { word, setWord, busyId, addWord, removeWord } = words
  const [query, setQuery] = useState('')
  const normalizedQuery = query.trim().toLocaleLowerCase()
  const customWords = useMemo(
    () => lexicon.customWords.filter((item) => item.word.toLocaleLowerCase().includes(normalizedQuery)),
    [lexicon.customWords, normalizedQuery],
  )
  const glossaryTerms = useMemo(
    () => lexicon.glossaryTerms.filter((term) => term.toLocaleLowerCase().includes(normalizedQuery)),
    [lexicon.glossaryTerms, normalizedQuery],
  )

  return (
    <div className="spellcheckDictionaryBody">
      {!online && <p className="spellcheckOfflineNotice">{t('spellcheck.offlineReadOnly')}</p>}
      <form className="spellcheckAddForm" onSubmit={(event) => void addWord(event)}>
        <label>
          <span>{t('spellcheck.newWord')}</span>
          <input value={word} maxLength={80} disabled={!online || busyId !== null} placeholder={t('spellcheck.newWordPlaceholder')} onChange={(event) => setWord(event.target.value)} />
        </label>
        <button type="submit" className="dialogSubmit spaceButton" disabled={!online || busyId !== null || !word.trim()}>
          {t(busyId === 'add' ? 'spellcheck.adding' : 'common.add')}
        </button>
      </form>
      <label className="spellcheckSearch">
        <span>{t('common.search')}</span>
        <input type="search" value={query} placeholder={t('spellcheck.searchPlaceholder')} onChange={(event) => setQuery(event.target.value)} />
      </label>
      <div className="spellcheckDictionaryColumns">
        <section className="spellcheckCustomWordsSection">
          <header>
            <strong>{t('spellcheck.customWords')}</strong>
            <span>{lexicon.customWords.length}</span>
          </header>
          {customWords.length ? (
            <ul className="spellcheckWordList">
              {customWords.map((item) => (
                <li key={item.id}>
                  <span>{item.word}</span>
                  <button
                    type="button"
                    className="spellcheckWordRemove compactDialogSecondaryAction spaceButton"
                    disabled={!online || busyId !== null}
                    aria-label={t('spellcheck.removeWord', { word: item.word })}
                    onClick={() => void removeWord(item)}
                  >
                    {t(busyId === item.id ? 'spellcheck.removing' : 'common.delete')}
                  </button>
                </li>
              ))}
            </ul>
          ) : <p className="spellcheckEmptyList">{t('spellcheck.noCustomWords')}</p>}
        </section>
        <section className="spellcheckGlossarySection">
          <header>
            <strong>{t('spellcheck.glossaryTerms')}</strong>
            <span>{lexicon.glossaryTerms.length}</span>
          </header>
          <p className="spellcheckSectionLead">
            {t(dictionary === 'ru' ? 'spellcheck.glossaryTermsLead' : 'spellcheck.glossaryTermsExactLead')}
          </p>
          {glossaryTerms.length ? (
            <ul className="spellcheckGlossaryTerms" tabIndex={0} aria-label={t('spellcheck.glossaryTerms')}>
              {glossaryTerms.map((term, index) => <li key={`${term}:${index}`}>{term}</li>)}
            </ul>
          ) : <p className="spellcheckEmptyList">{t('spellcheck.noGlossaryTerms')}</p>}
        </section>
      </div>
    </div>
  )
}
