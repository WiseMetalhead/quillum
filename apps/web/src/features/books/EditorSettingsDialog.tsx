import { type KeyboardEvent, useEffect, useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import DictionaryIcon from '~icons/solar/book-minimalistic-linear'
import InterfaceIcon from '~icons/solar/feed-linear'
import TypographyIcon from '~icons/solar/text-field-focus-linear'

import { ActionDialog } from '../shared/ActionDialog'
import { CustomSelect } from '../shared/CustomSelect'
import type { EditorPreferences } from './EditorPreferences'
import { SpellcheckDictionaryPanel } from './spellcheck/SpellcheckDictionaryPanel'
import type { SpellcheckLexicon, SpellcheckStatus } from './spellcheck/SpellcheckTypes'
import { useSpellcheckDictionaryWords } from './spellcheck/useSpellcheckDictionaryWords'

const sections = [
  { id: 'interface', label: 'documentEditor.settingsInterface', Icon: InterfaceIcon },
  { id: 'typography', label: 'documentEditor.settingsTypographyAndBehavior', Icon: TypographyIcon },
  { id: 'dictionary', label: 'documentEditor.settingsDictionary', Icon: DictionaryIcon },
] as const

type EditorSettingsSection = (typeof sections)[number]['id']
const toolbarLayouts = [
  { value: 'classic', label: 'documentEditor.toolbarLayoutClassic' },
  { value: 'bottom', label: 'documentEditor.toolbarLayoutBottom' },
  { value: 'contextual', label: 'documentEditor.toolbarLayoutContextual' },
] as const

type Props = {
  initialSection: EditorSettingsSection
  manuscriptId: string
  preferences: EditorPreferences
  readOnly: boolean
  canManageDictionary: boolean
  spellcheckStatus: SpellcheckStatus
  lexicon: SpellcheckLexicon | null
  onPreferencesChange: (patch: Partial<EditorPreferences>) => void
  onLexiconChange: (lexicon: SpellcheckLexicon) => Promise<void>
  onClose: () => void
  onError: (error: string) => void
}

export function EditorSettingsDialog({
  initialSection,
  manuscriptId,
  preferences,
  readOnly,
  canManageDictionary,
  spellcheckStatus,
  lexicon,
  onPreferencesChange,
  onLexiconChange,
  onClose,
  onError,
}: Props) {
  const { t } = useTranslation()
  const id = useId()
  const layoutRef = useRef<HTMLDivElement>(null)
  const [section, setSection] = useState(initialSection)
  const words = useSpellcheckDictionaryWords({
    manuscriptId,
    lexicon: canManageDictionary ? lexicon : null,
    online: !readOnly,
    onChange: onLexiconChange,
    onError,
  })
  const editingDictionary = words.busyId !== null

  useEffect(() => {
    const layout = layoutRef.current
    if (!layout) return
    const dialog = layout.closest('[role="dialog"]')
    if (!dialog) return
    const previousFocus = document.activeElement
    layout.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')?.focus({ preventScroll: true })

    function containTabFocus(event: globalThis.KeyboardEvent) {
      if (event.key !== 'Tab' || !dialog) return
      const targets = Array.from(dialog.querySelectorAll<HTMLElement>(
        'button:not(:disabled), input:not(:disabled), [tabindex="0"]',
      )).filter((element) => element.tabIndex >= 0 && element.getClientRects().length > 0)
      const first = targets[0]
      const last = targets.at(-1)
      if (!first || !last) return
      const active = document.activeElement
      const boundary = event.shiftKey ? first : last
      if (active !== boundary && dialog.contains(active)) return
      event.preventDefault()
      const target = event.shiftKey ? last : first
      target.focus()
    }

    document.addEventListener('keydown', containTabFocus)
    return () => {
      document.removeEventListener('keydown', containTabFocus)
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected) {
        previousFocus.focus({ preventScroll: true })
      }
    }
  }, [])

  function moveTabFocus(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    let next: number
    switch (event.key) {
      case 'ArrowDown':
        next = (index + 1) % sections.length
        break
      case 'ArrowUp':
        next = (index + sections.length - 1) % sections.length
        break
      case 'Home':
        next = 0
        break
      case 'End':
        next = sections.length - 1
        break
      default:
        return
    }
    event.preventDefault()
    const nextSection = sections[next].id
    setSection(nextSection)
    document.getElementById(`${id}-${nextSection}-tab`)?.focus()
  }

  return (
    <ActionDialog
      variant="structured"
      className="editorSettingsDialog"
      title={t('documentEditor.settings')}
      closeLabel={t('common.close')}
      busy={editingDictionary}
      escapeAction={() => {
        if (!layoutRef.current?.querySelector('[role="combobox"][aria-expanded="true"]')) onClose()
      }}
      onClose={onClose}
    >
      <div className="editorSettingsLayout" ref={layoutRef}>
        <nav className="editorSettingsNavigation" role="tablist" aria-label={t('settings.views')} aria-orientation="vertical">
          {sections.map(({ id: name, label, Icon }, index) => (
            <button
              key={name}
              id={`${id}-${name}-tab`}
              type="button"
              role="tab"
              className="spaceButton"
              tabIndex={section === name ? 0 : -1}
              aria-selected={section === name}
              aria-controls={`${id}-${name}-panel`}
              onClick={() => setSection(name)}
              onKeyDown={(event) => moveTabFocus(event, index)}
            >
              <Icon aria-hidden="true" />
              <span>{t(label)}</span>
            </button>
          ))}
        </nav>

        <div className="editorSettingsPanel" id={`${id}-interface-panel`} role="tabpanel" aria-labelledby={`${id}-interface-tab`} tabIndex={0} hidden={section !== 'interface'}>
          <section className="editorSettingsGroup">
            <h3 id={`${id}-toolbar-layout`}>{t('documentEditor.toolbarLayout')}</h3>
            <fieldset className="editorToolbarCards" aria-labelledby={`${id}-toolbar-layout`} disabled={readOnly}>
              {toolbarLayouts.map(({ value, label }) => (
                <label key={value} className="editorToolbarCard">
                  <span className={`editorToolbarPreview editorToolbarPreview-${value}`} aria-hidden="true">
                    <span className="editorToolbarPreviewTitle" />
                    <span className="editorToolbarPreviewText" />
                    <span className="editorToolbarPreviewBar" />
                  </span>
                  <span className="editorToolbarCardLabel">
                    <input
                      type="radio"
                      name={`${id}-toolbar-layout`}
                      value={value}
                      checked={(preferences.toolbarLayout ?? 'classic') === value}
                      onChange={() => onPreferencesChange({ toolbarLayout: value })}
                    />
                    <span>{t(label)}</span>
                  </span>
                </label>
              ))}
            </fieldset>
          </section>
        </div>

        <div className="editorSettingsPanel" id={`${id}-typography-panel`} role="tabpanel" aria-labelledby={`${id}-typography-tab`} tabIndex={0} hidden={section !== 'typography'}>
          <section className="editorSettingsGroup">
            <h3>{t('documentEditor.settingsTypography')}</h3>
            <div className="editorSettingRow">
              <span>
                <strong>{t('documentEditor.fontSize')}</strong>
                <small>{t('documentEditor.fontSizeLead')}</small>
              </span>
              <CustomSelect
                aria-label={t('documentEditor.fontSize')}
                value={preferences.fontSize}
                disabled={readOnly}
                onChange={(event) => onPreferencesChange({ fontSize: Number(event.target.value) })}
              >
                {[14, 16, 18, 20, 22, 24].map((size) => (
                  <option key={size} value={size}>{t('documentEditor.fontSizeOption', { size })}</option>
                ))}
              </CustomSelect>
            </div>
          </section>

          <section className="editorSettingsGroup">
            <h3>{t('documentEditor.settingsBehavior')}</h3>
            <label className="editorSettingRow">
              <span>
                <strong>{t('documentEditor.smartQuotes')}</strong>
                <small>{t('documentEditor.smartQuotesLead')}</small>
              </span>
              <input type="checkbox" checked={preferences.smartQuotes} disabled={readOnly} onChange={(event) => onPreferencesChange({ smartQuotes: event.target.checked })} />
            </label>
            <div className="editorSettingRow nested">
              <strong>{t('documentEditor.quoteStyle')}</strong>
              <CustomSelect
                aria-label={t('documentEditor.quoteStyle')}
                value={preferences.quoteStyle}
                disabled={readOnly || !preferences.smartQuotes}
                onChange={(event) => onPreferencesChange({ quoteStyle: event.target.value as EditorPreferences['quoteStyle'] })}
              >
                <option value="guillemets">«…»</option>
                <option value="curly">“…”</option>
              </CustomSelect>
            </div>
            <label className="editorSettingRow">
              <span>
                <strong>{t('documentEditor.capitalize')}</strong>
                <small>{t('documentEditor.capitalizeLead')}</small>
              </span>
              <input type="checkbox" checked={preferences.autoCapitalize} disabled={readOnly} onChange={(event) => onPreferencesChange({ autoCapitalize: event.target.checked })} />
            </label>
            <label className="editorSettingRow">
              <span>
                <strong>{t('documentEditor.autoReplace')}</strong>
                <small>{t('documentEditor.autoReplaceLead')}</small>
              </span>
              <input type="checkbox" checked={preferences.autoReplace} disabled={readOnly} onChange={(event) => onPreferencesChange({ autoReplace: event.target.checked })} />
            </label>
          </section>
        </div>

        <div className="editorSettingsPanel" id={`${id}-dictionary-panel`} role="tabpanel" aria-labelledby={`${id}-dictionary-tab`} tabIndex={0} hidden={section !== 'dictionary'}>
          <section className="editorSettingsGroup">
            <h3>{t('spellcheck.setting')}</h3>
            <label className="editorSettingRow">
              <span>
                <small>{t('spellcheck.settingLead')}</small>
                {preferences.spellcheckEnabled && (
                  <small className={`spellcheckSettingStatus ${spellcheckStatus}`} role="status">{t(`spellcheck.status.${spellcheckStatus}`)}</small>
                )}
              </span>
              <input
                type="checkbox"
                aria-label={t('spellcheck.setting')}
                checked={preferences.spellcheckEnabled}
                disabled={readOnly || editingDictionary}
                onChange={(event) => onPreferencesChange({ spellcheckEnabled: event.target.checked })}
              />
            </label>
            <div className="editorSettingRow nested">
              <span>
                <strong>{t('spellcheck.dictionary')}</strong>
                <small>{t('spellcheck.dictionaryLead')}</small>
              </span>
              <CustomSelect
                aria-label={t('spellcheck.dictionary')}
                value={preferences.spellcheckDictionary}
                disabled={readOnly || editingDictionary || !preferences.spellcheckEnabled}
                onChange={(event) => onPreferencesChange({ spellcheckDictionary: event.target.value as EditorPreferences['spellcheckDictionary'] })}
              >
                <option value="ru">{t('spellcheck.dictionaries.ru')}</option>
                <option value="en-US">{t('spellcheck.dictionaries.enUs')}</option>
                <option value="en-GB">{t('spellcheck.dictionaries.enGb')}</option>
              </CustomSelect>
            </div>
          </section>

          {canManageDictionary && (
            <section className="editorSettingsGroup editorSettingsDictionary">
              <h3>{t('spellcheck.dictionaryTitle')}</h3>
              {!preferences.spellcheckEnabled && <p>{t('documentEditor.settingsEnableSpellcheck')}</p>}
              {preferences.spellcheckEnabled && lexicon && spellcheckStatus === 'ready' && (
                <>
                  <p>{t(lexicon.scope.type === 'series' ? 'spellcheck.seriesScope' : 'spellcheck.manuscriptScope')}</p>
                  <SpellcheckDictionaryPanel lexicon={lexicon} dictionary={preferences.spellcheckDictionary} online={!readOnly} words={words} />
                </>
              )}
            </section>
          )}
        </div>
      </div>
    </ActionDialog>
  )
}
