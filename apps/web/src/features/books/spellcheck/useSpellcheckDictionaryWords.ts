import { type FormEvent, useState } from 'react'

import { apiRequest } from '../../../api/client'
import type { SpellcheckCustomWord, SpellcheckLexicon } from './SpellcheckTypes'

type Options = {
  manuscriptId: string
  lexicon: SpellcheckLexicon | null
  online: boolean
  onChange: (lexicon: SpellcheckLexicon) => void | Promise<void>
  onError: (error: string) => void
}

export function useSpellcheckDictionaryWords({ manuscriptId, lexicon, online, onChange, onError }: Options) {
  const [word, setWord] = useState('')
  const [busyId, setBusyId] = useState<string | null>(null)

  async function addWord(event: FormEvent) {
    event.preventDefault()
    if (!lexicon || !online || busyId !== null || !word.trim()) return
    setBusyId('add')
    try {
      const payload = await apiRequest<{ word: SpellcheckCustomWord }>(
        `/api/manuscripts/${manuscriptId}/spellcheck-lexicon/words/`,
        { method: 'POST', body: JSON.stringify({ word: word.trim() }) },
      )
      const customWords = lexicon.customWords.some((item) => item.id === payload.word.id)
        ? lexicon.customWords
        : [...lexicon.customWords, payload.word]
      onError('')
      await onChange({ ...lexicon, revision: new Date().toISOString(), customWords })
      setWord('')
    } catch (error) {
      onError(error instanceof Error ? error.message : 'spellcheck_word_add_failed')
    } finally {
      setBusyId(null)
    }
  }

  async function removeWord(item: SpellcheckCustomWord) {
    if (!lexicon || !online || busyId !== null) return
    setBusyId(item.id)
    try {
      await apiRequest(`/api/manuscripts/${manuscriptId}/spellcheck-lexicon/words/${item.id}/`, { method: 'DELETE' })
      onError('')
      await onChange({
        ...lexicon,
        revision: new Date().toISOString(),
        customWords: lexicon.customWords.filter((word) => word.id !== item.id),
      })
    } catch (error) {
      onError(error instanceof Error ? error.message : 'spellcheck_word_delete_failed')
    } finally {
      setBusyId(null)
    }
  }

  return { word, setWord, busyId, addWord, removeWord }
}
