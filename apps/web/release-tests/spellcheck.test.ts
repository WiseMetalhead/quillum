import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

import { getSchema } from '@tiptap/core'
import { EditorState, type Plugin } from '@tiptap/pm/state'
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view'
import { createHeadlessEditorExtensions } from '@quillum/editor-schema'
import nspell from 'nspell'
import { createSpellcheckExtension, spellcheckPluginKey } from '../src/features/books/spellcheck/SpellcheckExtension.ts'
import { SpellcheckProvider } from '../src/features/books/spellcheck/SpellcheckProvider.ts'
import type { SpellcheckPopupTarget } from '../src/features/books/spellcheck/SpellcheckTypes.ts'
import RussianStemmer from '../src/features/books/spellcheck/vendor/snowball/russian-stemmer.js'

const vendor = new URL('../src/features/books/spellcheck/vendor/', import.meta.url)

async function dictionary(name: string) {
  const root = new URL(`${name}/`, vendor)
  return nspell({
    aff: await readFile(fileURLToPath(new URL('index.aff', root)), 'utf8'),
    dic: await readFile(fileURLToPath(new URL('index.dic', root)), 'utf8'),
  })
}

test('bundled dictionaries cover Russian and both English variants', async () => {
  const [russian, englishUs, englishGb] = await Promise.all([
    dictionary('ru'),
    dictionary('en-us'),
    dictionary('en-gb'),
  ])
  assert.equal(russian.correct('рукописи'), true)
  assert.equal(russian.correct('ошипка'), false)
  assert.ok(russian.suggest('ошипка').includes('ошибка'))
  for (const word of ['какие-то', 'как-нибудь', 'чего-то']) {
    assert.equal(word.split('-').every((part) => russian.correct(part)), true)
  }
  assert.equal(englishUs.correct('color'), true)
  assert.equal(englishGb.correct('colour'), true)
})

test('Snowball groups regular Russian proper-name forms but not irregular names', () => {
  const stemmer = new RussianStemmer()
  assert.equal(stemmer.stem('альтарион'), stemmer.stem('альтариона'))
  assert.equal(stemmer.stem('элирия'), stemmer.stem('элирией'))
  assert.notEqual(stemmer.stem('лев'), stemmer.stem('льва'))
})

test('only underlined clicks open suggestions and leave native caret placement enabled', () => {
  const targets: SpellcheckPopupTarget[] = []
  const extension = createSpellcheckExtension({
    provider: new SpellcheckProvider(),
    onOpen: (target) => targets.push(target),
    onError: (error) => { throw error },
  })
  const factory = extension.config.addProseMirrorPlugins
  assert.ok(factory)
  const [plugin]: Plugin[] = Reflect.apply(factory, {}, [])
  const schema = getSchema(createHeadlessEditorExtensions())
  const doc = schema.node('doc', null, [schema.node('paragraph', null, [schema.text('ошипка рядом')])])
  const initial = EditorState.create({ doc, plugins: [plugin] })
  const boundary = 7
  const state = initial.apply(initial.tr.setMeta(spellcheckPluginKey, {
    enabled: true,
    decorations: DecorationSet.create(doc, [
      Decoration.inline(1, boundary, { class: 'spellcheckError' }, { word: 'ошипка' }),
    ]),
  }))
  const view = { state, coordsAtPos: () => ({ top: 0, right: 0, bottom: 0, left: 0 }) } as EditorView
  const click = (underlined: boolean) => ({
    target: { closest: () => underlined ? {} : null },
  }) as unknown as MouseEvent

  assert.equal(plugin.props.handleClick?.(view, boundary, click(false)), false)
  assert.equal(targets.length, 0)
  assert.equal(plugin.props.handleClick?.(view, boundary, click(true)), false)
  assert.equal(targets.at(-1)?.activation, 'pointer')

  let prevented = false
  const shortcut = {
    key: 'F10',
    shiftKey: true,
    preventDefault: () => { prevented = true },
  } as KeyboardEvent
  assert.equal(plugin.props.handleKeyDown?.(view, shortcut), true)
  assert.equal(prevented, true)
  assert.equal(targets.at(-1)?.activation, 'keyboard')
})
