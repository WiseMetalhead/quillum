import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

function source(path: string) {
  return readFile(new URL(`../src/${path}`, import.meta.url), 'utf8')
}

test('centered dialogs share the storage picker control scale with separate mobile rules', async () => {
  const [tokens, picker, action, primitives] = await Promise.all([
    source('styles/tokens.css'),
    source('features/shared/StorageImagePickerDialog.css'),
    source('features/shared/ActionDialog.css'),
    source('features/shared/DialogPrimitives.css'),
  ])

  assert.match(tokens, /--dialog-title-size: 1\.0625rem;/)
  assert.match(tokens, /--dialog-close-size: 30px;/)
  assert.match(tokens, /--dialog-action-height: 34px;/)
  for (const css of [picker, action, primitives]) {
    assert.match(css, /font-size: var\(--dialog-title-size\)/)
    assert.match(css, /width: var\(--dialog-close-size\)/)
    assert.match(css, /min-height: var\(--dialog-action-height\)/)
    assert.doesNotMatch(css, /var\(--ui-scale\)|\bzoom\s*:/)
  }

  assert.match(action, /@media \(min-width: 521px\)[\s\S]*?\.standardDialogContent \.dialogSubmit,[\s\S]*?min-height: var\(--dialog-action-height\)/)
  assert.match(primitives, /@media \(min-width: 521px\)[\s\S]*?\.dialogScrollLayout \.dialogScrollBody \{[^}]*overflow-y: auto;/)
  assert.match(primitives, /@media \(max-width: 520px\)[\s\S]*?\.mobileFullView/)
})

test('manuscript export keeps room for the tree and settings with compact controls', async () => {
  const css = await source('features/books/ManuscriptExportDialog.css')
  assert.match(css, /\.exportDialog \{[^}]*width: min\(960px, calc\(100vw - 32px\)\);/)
  assert.match(css, /\.exportDialogBody \{[^}]*grid-template-columns: minmax\(0, 1\.1fr\) minmax\(280px, 0\.9fr\);/)
  assert.match(css, /\.exportTree \{[^}]*overflow: auto;/)
  assert.match(css, /\.exportDialogBody \.spaceButton \{[^}]*min-height: var\(--dialog-action-height\);/)
  assert.match(css, /@media \(max-width: 760px\)[\s\S]*?\.exportDialogBody \{[^}]*grid-template-columns: 1fr;/)
})

test('phone export opens the shared format sheet above the export view', async () => {
  const [picker, css] = await Promise.all([
    source('features/books/ManuscriptExportFormatPickerDialog.tsx'),
    source('features/books/ManuscriptExportDialog.css'),
  ])
  assert.match(picker, /if \(isMobile\) \{\s*return \(\s*<MobileSettingsSheet/)
  assert.match(picker, /className="mobileChoiceList exportFormatPickerMobileOptions"/)
  assert.match(picker, /finishAfterExit\(\(\) => onSelect\(selected\)\)/)
  assert.match(picker, /type="button" className="dialogCancel spaceButton" onClick=\{close\}/)
  assert.match(picker, /className="exportFormatPickerDialog" role="dialog"/)
  const viewLayer = Number(css.match(/\.dialogBackdrop\.exportDialogBackdrop \{\s*z-index: (\d+)/)?.[1])
  const sheetLayer = Number(css.match(/\.accountSheetBackdrop\.exportFormatPickerSheetBackdrop \{\s*z-index: (\d+)/)?.[1])
  assert.ok(sheetLayer > viewLayer)
})
