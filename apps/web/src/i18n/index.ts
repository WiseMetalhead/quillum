import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'
import { en } from './locales/en'

export const supportedLanguages = ['en', 'ru', 'be'] as const
export type SupportedLanguage = (typeof supportedLanguages)[number]

export const languageLabelKeys = {
  en: 'common.english',
  ru: 'common.russian',
  be: 'common.belarusian',
} as const satisfies Record<SupportedLanguage, string>

const LANGUAGE_STORAGE_KEY = 'quillum.interface-language'

export function normalizeLanguage(value: string | null | undefined): SupportedLanguage | null {
  const language = value?.trim().toLowerCase().split('-')[0]
  return supportedLanguages.find((candidate) => candidate === language) ?? null
}

export function detectedLanguage(): SupportedLanguage {
  const stored = normalizeLanguage(window.localStorage.getItem(LANGUAGE_STORAGE_KEY))
  if (stored) return stored
  for (const language of navigator.languages ?? [navigator.language]) {
    const normalized = normalizeLanguage(language)
    if (normalized) return normalized
  }
  return 'en'
}

const loadCatalog = {
  ru: () => import('./locales/ru').then((module) => module.ru),
  be: () => import('./locales/be').then((module) => module.be),
}

async function initializeInterfaceLanguage() {
  const preferred = detectedLanguage()
  const catalog = preferred === 'en' ? null : await loadCatalog[preferred]().catch(() => null)
  const language = catalog ? preferred : 'en'
  document.documentElement.lang = language
  return i18n.use(initReactI18next).init({
    resources: {
      en: { translation: en },
      ...(catalog ? { [preferred]: { translation: catalog } } : {}),
    },
    lng: language,
    fallbackLng: 'en',
    supportedLngs: [...supportedLanguages],
    load: 'languageOnly',
    interpolation: { escapeValue: false },
    returnNull: false,
  })
}

export const interfaceLanguageReady = initializeInterfaceLanguage()

let changeLanguageRequest = 0

export async function setInterfaceLanguage(
  value: string,
  options: { persist?: boolean } = {},
): Promise<SupportedLanguage> {
  const request = ++changeLanguageRequest
  await interfaceLanguageReady
  const language = normalizeLanguage(value) ?? 'en'
  if (language !== 'en' && !i18n.hasResourceBundle(language, 'translation')) {
    const catalog = await loadCatalog[language]().catch(() => null)
    if (!catalog) return normalizeLanguage(i18n.resolvedLanguage) ?? 'en'
    i18n.addResourceBundle(language, 'translation', catalog)
  }
  if (request !== changeLanguageRequest) return normalizeLanguage(i18n.resolvedLanguage) ?? 'en'
  if (options.persist !== false) {
    window.localStorage.setItem(LANGUAGE_STORAGE_KEY, language)
  }
  document.documentElement.lang = language
  await i18n.changeLanguage(language)
  return language
}

export default i18n
