import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { measureBoardsNoteColumns } from '../src/features/books/BoardsNoteColumns.ts'

test('desktop note editor keeps one stable surface across its lazy fallback', async () => {
  const css = await readFile(
    new URL('../src/features/books/BoardsPage.css', import.meta.url),
    'utf8',
  )

  assert.match(
    css,
    /@media \(min-width: 521px\)[\s\S]*?\.boardsEditorBackdrop,\s*\.boardsEditorBackdrop > \.boardsEditor\s*\{ animation: none; \}/,
  )
})

test('note columns are remeasured after the loading grid returns', async () => {
  const source = await readFile(
    new URL('../src/features/books/BoardsPage.tsx', import.meta.url),
    'utf8',
  )

  assert.match(source, /\}, \[editorOpen, filteredNotes\.length, loading\]\)/)
})

test('board tab actions escape the scrolling tab strip', async () => {
  const [page, menu, css] = await Promise.all([
    readFile(new URL('../src/features/books/BoardsPage.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../src/features/books/BoardsTabMenu.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../src/features/books/BoardsPage.css', import.meta.url), 'utf8'),
  ])

  assert.match(page, /<BoardsTabMenu\b/)
  assert.match(menu, /createPortal\([\s\S]*className="boardsTabPopover"[\s\S]*document\.body/)
  assert.match(css, /\.boardsTabsScroll\s*\{[^}]*overflow-x:\s*auto/)
  assert.match(css, /\.boardsTabPopover\s*\{[^}]*position:\s*fixed/)
})

test('compact Boards fits a sixth column when the notes can narrow slightly', () => {
  const style = {
    columnGap: '12.6px',
    paddingLeft: '18px',
    paddingRight: '18px',
    getPropertyValue: (property: string) => property === '--ui-scale' ? '0.9' : '250px',
  }

  assert.equal(measureBoardsNoteColumns(1471, style), 6)
  assert.equal(measureBoardsNoteColumns(1448, style), 5)
})

test('Boards column measurement excludes padding at standard desktop density', () => {
  const style = {
    columnGap: '14px',
    paddingLeft: '20px',
    paddingRight: '20px',
    getPropertyValue: (property: string) => property === '--ui-scale' ? '1' : '250px',
  }

  assert.equal(measureBoardsNoteColumns(818, style), 3)
  assert.equal(measureBoardsNoteColumns(817, style), 2)
})
