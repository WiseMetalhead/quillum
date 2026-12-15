import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

const sourceRoot = new URL('../src/', import.meta.url)

test('security and notification settings share card-heading and description typography', async () => {
  const [settings, notifications] = await Promise.all([
    readFile(new URL('features/settings/SettingsPage.css', sourceRoot), 'utf8'),
    readFile(new URL('features/settings/NotificationSettingsTab.css', sourceRoot), 'utf8'),
  ])
  for (const [source, heading, description] of [
    [settings, /\.authorProfileSectionHeader h3\s*\{([^}]+)\}/, /\.twoFactorOption p,[^{]+\{([^}]+)\}/],
    [notifications, /\.notificationRuleCard h3\s*\{([^}]+)\}/, /\.notificationRuleCard header p\s*\{([^}]+)\}/],
  ] as const) {
    const headingStyle = source.match(heading)?.[1] ?? ''
    const descriptionStyle = source.match(description)?.[1] ?? ''
    assert.match(headingStyle, /font-size: var\(--text-size-section\);/)
    assert.match(headingStyle, /line-height: var\(--text-line-heading\);/)
    assert.match(descriptionStyle, /font-size: var\(--text-size-body-small\);/)
    assert.match(descriptionStyle, /line-height: var\(--text-line-body\);/)
  }
})
