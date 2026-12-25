import assert from 'node:assert/strict'
import test from 'node:test'
import { getSchema } from '@tiptap/core'
import type { Editor } from '@tiptap/core'
import { history, undoDepth } from '@tiptap/pm/history'
import { EditorState } from '@tiptap/pm/state'
import type { Plugin, Transaction } from '@tiptap/pm/state'
import { createHeadlessEditorExtensions } from '@quillum/editor-schema'
import {
  glossaryMentionDecorations,
  GlossaryMentionHighlight,
  savedGlossaryHighlightSnapshot,
  setGlossaryMentionHighlight,
} from '../src/features/books/GlossaryMentionHighlight.ts'

const schema = getSchema(createHeadlessEditorExtensions())
const doc = schema.nodeFromJSON({
  type: 'doc',
  content: [
    { type: 'paragraph', content: [
      { type: 'text', text: '🧭 Луна ' },
      { type: 'text', marks: [{ type: 'bold' }], text: 'Л' },
      { type: 'text', text: 'у' },
      { type: 'hardBreak' },
      { type: 'text', text: 'Лу' },
    ] },
    { type: 'sceneBreak' },
    { type: 'paragraph', content: [{ type: 'text', text: 'Лу' }] },
  ],
})

test('places glossary highlights inside their rich-text blocks', () => {
  const ranges = glossaryMentionDecorations(doc, [[0, 8, 10], [0, 11, 13], [2, 0, 2]])
  assert.ok(ranges)
  assert.deepEqual(ranges.find().map(({ from, to }) => doc.textBetween(from, to)), ['Лу', 'Лу', 'Лу'])
  assert.deepEqual(ranges.find().map(({ from, to }) => [from, to]), [[9, 11], [12, 14], [17, 19]])
  assert.equal(glossaryMentionDecorations(doc, [[1, 0, 1]]), null)
  assert.equal(glossaryMentionDecorations(doc, [[0, 10, 14]]), null)
})

test('highlighting leaves the saved document and undo history intact and clears after edits', () => {
  const factory = GlossaryMentionHighlight.config.addProseMirrorPlugins
  assert.ok(factory)
  const [plugin]: Plugin[] = Reflect.apply(factory, {}, [])
  let state = EditorState.create({ doc, plugins: [history(), plugin] })
  const originalSelection = state.selection
  const editor = {
    get state() { return state },
    view: { dispatch: (transaction: Transaction) => { state = state.apply(transaction) } },
  } as Editor

  assert.ok(setGlossaryMentionHighlight(editor, [[0, 8, 10]]))
  assert.equal(plugin.getState(state).find().length, 1)
  assert.equal(state.doc, doc)
  assert.equal(state.selection, originalSelection)
  assert.equal(undoDepth(state), 0)

  assert.ok(setGlossaryMentionHighlight(editor, []))
  assert.equal(plugin.getState(state).find().length, 0)
  assert.ok(setGlossaryMentionHighlight(editor, [[0, 8, 10]]))
  state = state.apply(state.tr.insertText('Луна ', 1))
  assert.equal(plugin.getState(state).find().length, 0)
  assert.equal(undoDepth(state), 1)
})

test('a saved glossary snapshot replaces ranges only for the current text and request', () => {
  const factory = GlossaryMentionHighlight.config.addProseMirrorPlugins
  assert.ok(factory)
  const [plugin]: Plugin[] = Reflect.apply(factory, {}, [])
  let state = EditorState.create({ doc, plugins: [plugin] })
  const editor = {
    get state() { return state },
    view: { dispatch: (transaction: Transaction) => { state = state.apply(transaction) } },
  } as Editor

  const initial = savedGlossaryHighlightSnapshot(editor, state.doc, 4)
  assert.ok(initial.show([[0, 8, 10], [2, 0, 2]]))
  state = state.apply(state.tr.insertText('Лу и Лу', 17, 19))
  assert.equal(plugin.getState(state).find().length, 0)
  assert.equal(initial.show([[0, 8, 10], [2, 0, 2]]), false)

  const inFlight = new AbortController()
  const cancelled = savedGlossaryHighlightSnapshot(editor, state.doc, 5, inFlight.signal)
  inFlight.abort()
  assert.equal(cancelled.show([[2, 0, 2], [2, 5, 7]]), false)
  assert.equal(plugin.getState(state).find().length, 0)

  const refreshed = savedGlossaryHighlightSnapshot(editor, state.doc, 5)
  assert.ok(refreshed.show([[2, 0, 2], [2, 5, 7]]))
  assert.deepEqual(plugin.getState(state).find().map(({ from, to }) => (
    state.doc.textBetween(from, to)
  )), ['Лу', 'Лу'])
  assert.ok(refreshed.show([]))
  assert.equal(plugin.getState(state).find().length, 0)
})
