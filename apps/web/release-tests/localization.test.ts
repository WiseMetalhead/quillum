import assert from 'node:assert/strict'
import test from 'node:test'
import { be } from '../src/i18n/locales/be.ts'
import { en } from '../src/i18n/locales/en.ts'
import { ru } from '../src/i18n/locales/ru.ts'

type Catalog = { readonly [key: string]: string | Catalog }

const pluralSuffix = /_(zero|one|two|few|many|other)$/

function flatten(catalog: Catalog, prefix = ''): Map<string, string> {
  const entries = new Map<string, string>()
  for (const [key, value] of Object.entries(catalog)) {
    const path = prefix + key
    if (typeof value === 'string') {
      entries.set(path, value)
    } else {
      for (const [nestedKey, nestedValue] of flatten(value, `${path}.`)) {
        entries.set(nestedKey, nestedValue)
      }
    }
  }
  return entries
}

function interpolationVariables(value: string) {
  return Array.from(
    new Set(Array.from(value.matchAll(/\{\{\s*(.*?)\s*\}\}/g), (match) => match[1])),
  ).sort()
}

function catalogKeys(entries: Map<string, string>) {
  return Array.from(new Set(Array.from(entries.keys(), (key) => key.replace(pluralSuffix, '')))).sort()
}

test('all interface catalogs cover the same strings, plural forms and interpolation variables', () => {
  const english = flatten(en)
  for (const [language, catalog] of Object.entries({ en, ru, be })) {
    const entries = flatten(catalog)
    assert.deepEqual(catalogKeys(entries), catalogKeys(english), `${language}: interface keys`)
    for (const [path, value] of english) {
      if (!pluralSuffix.test(path)) {
        assert.ok(entries.has(path), `${language}: missing ${path}`)
      } else if (path.endsWith('_other')) {
        const base = path.replace(pluralSuffix, '')
        for (const category of new Intl.PluralRules(language).resolvedOptions().pluralCategories) {
          assert.ok(entries.has(`${base}_${category}`), `${language}: missing ${base}_${category}`)
        }
      }
      const localized = entries.get(path)
      if (localized !== undefined) {
        assert.deepEqual(
          interpolationVariables(localized), interpolationVariables(value), `${language}: ${path}`,
        )
      }
    }
    for (const [path, value] of entries) {
      assert.ok(value.trim(), `${language}: empty ${path}`)
      if (english.has(path)) continue
      const source = english.get(path.replace(pluralSuffix, '_other'))
      assert.ok(source, `${language}: unexpected ${path}`)
      assert.deepEqual(
        interpolationVariables(value), interpolationVariables(source), `${language}: ${path}`,
      )
    }
  }
})
