import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

function source(path: string) {
  return readFile(new URL(`../src/${path}`, import.meta.url), 'utf8')
}

test('compact dimensions belong to the authenticated pointer-based desktop shell', async () => {
  const [app, tokens, shell, responsive] = await Promise.all([
    source('App.tsx'),
    source('styles/tokens.css'),
    source('styles/shell.css'),
    source('styles/responsive.css'),
  ])
  assert.match(app, /authenticatedShell \? 'authenticatedShell' : ''/)
  assert.match(tokens, /:root \{[^}]*--ui-scale: 1;/)
  assert.match(shell, /@media \(min-width: 861px\) and \(hover: hover\) and \(pointer: fine\)\s*\{\s*\.shell\.authenticatedShell\s*\{\s*--ui-scale: 0\.9;/)
  assert.doesNotMatch(shell, /\bzoom\s*:/)
  assert.doesNotMatch(responsive, /--ui-scale/)
  assert.match(shell, /\.shell \{[^}]*padding-top: var\(--app-header-height\);/)
  assert.match(shell, /\.shell :where\(\[role="dialog"\], \[role="alertdialog"\], dialog\) \{\s*--ui-scale: 1;/)
  assert.match(shell, /\.appHeader \{[^}]*height: var\(--app-header-height\);/)
})

test('density applies to library and editor controls without scaling manuscript typography or modal dimensions', async () => {
  const [library, editor, dialog, picker, exporter] = await Promise.all([
    source('features/books/ManuscriptsPage.css'),
    source('features/books/DocumentEditor.css'),
    source('features/shared/ActionDialog.css'),
    source('features/shared/StorageImagePickerDialog.css'),
    source('features/books/ManuscriptExportDialog.css'),
  ])
  assert.match(library, /\.manuscriptToolbar \{[^}]*min-height: var\(--workspace-toolbar-height\);/)
  assert.match(library, /\.manuscriptList\.hasItems \{[^}]*calc\(420px \* var\(--ui-scale\)\)/)
  const manuscriptCard = library.match(/\.oneShotCard \{([^}]*)\}/)?.[1] ?? ''
  assert.match(manuscriptCard, /min-height: calc\(190px \* var\(--ui-scale\)\);/)
  assert.doesNotMatch(manuscriptCard, /^\s*height:/m)
  assert.match(editor, /\.editorToolbar \{[^}]*min-height: calc\(52px \* var\(--ui-scale\)\);/)
  assert.match(editor, /\.tiptapEditor \{[^}]*font-size: var\(--editor-font-size, 16px\);/)
  for (const modalStyles of [dialog, picker, exporter]) {
    assert.doesNotMatch(modalStyles, /--ui-scale/)
  }
})

test('editor tasks load their shared styles without opening the Planner route', async () => {
  const [tasks, styles, inspector] = await Promise.all([
    source('features/books/PlannerTasks.tsx'),
    source('features/books/PlannerTasks.css'),
    source('features/books/EditorTasksPanel.css'),
  ])
  assert.match(tasks, /import '\.\/PlannerTasks\.css'/)
  assert.match(styles, /^\.plannerTasks \{[^}]*display: flex;/m)
  assert.match(styles, /button\.plannerAddTask \{[^}]*background: var\(--color-action-primary\)/)
  assert.match(styles, /\.plannerTaskEmpty \{[^}]*display: grid;/)
  assert.match(styles, /\.plannerItemFormGrid \{[^}]*display: grid;/)
  assert.match(inspector, /\.plannerTasks\.editorTasks \{[^}]*border: 0;/)
})

test('glossary articles load rich text styles in the inspector without visiting the glossary page', async () => {
  const [document, styles, inspector] = await Promise.all([
    source('features/books/GlossaryArticleDocument.tsx'),
    source('features/books/GlossaryArticleDocument.css'),
    source('features/books/GlossaryInspectorPanel.css'),
  ])
  assert.match(document, /import '\.\/GlossaryArticleDocument\.css'/)
  assert.match(styles, /\.glossaryTiptap blockquote \{[^}]*border-left:/)
  assert.match(styles, /\.glossaryCallout\[data-kind='warning'\] \{[^}]*background:/)
  assert.match(styles, /\.glossaryTiptap \.tableWrapper \{[^}]*overflow-x: auto;/)
  assert.match(styles, /\.glossaryTiptap td \{[^}]*border:/)
  assert.match(inspector, /\.glossaryInspectorReader \.glossaryTiptap \{[^}]*min-height: 0;/)
})

test('settings controls are independent of admin and image picker styles', async () => {
  const [admin, storage] = await Promise.all([
    source('features/admin/AdminPage.css'),
    source('features/settings/StorageTab.tsx'),
  ])
  assert.doesNotMatch(admin, /^\.avatarPreview\b/m)
  assert.doesNotMatch(storage, /storagePickerSecondaryAction/)
})

test('desktop Planner overrides retain the same toolbar height and sidebar as Boards', async () => {
  const [shell, shared, boards, planner] = await Promise.all([
    source('styles/shell.css'),
    source('styles/shared.css'),
    source('features/books/BoardsPage.css'),
    source('features/books/PlannerPage.css'),
  ])
  assert.match(shell, /--workspace-toolbar-height: calc\(62px \* var\(--ui-scale\)\);/)
  assert.match(shell, /@media \(min-width: 861px\) and \(max-width: 1180px\)[^{]*\{\s*\.shell\.authenticatedShell\s*\{\s*--workspace-sidebar-width: calc\(230px \* var\(--ui-scale\)\);/)
  assert.match(shared, /\.sidebarPage \{[^}]*grid-template-columns: var\(--workspace-sidebar-width\) /)
  assert.match(boards, /\.boardsPage \{[^}]*grid-template-columns: var\(--workspace-sidebar-width\) /)
  assert.match(boards, /\.boardsMainHeader \{[^}]*min-height: var\(--workspace-toolbar-height\);/)
  for (const selector of [
    '.plannerPlanHeader',
    '.plannerPage .plannerTasks:not(.editorTasks) .plannerTasksHeader',
    '.plannerPage .plannerCalendarHeader',
    '.plannerCalendarAgendaHeader',
  ]) {
    const headerRule = planner.slice(planner.indexOf(`${selector} {`)).split('}')[0]
    assert.match(headerRule, /min-height: var\(--workspace-toolbar-height\);/, selector)
  }
  assert.match(planner, /grid-template-rows: var\(--workspace-toolbar-height\) minmax\(0, 1fr\);/)
})
