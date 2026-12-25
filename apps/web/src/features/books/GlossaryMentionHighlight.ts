import { Extension } from '@tiptap/core'
import type { Editor } from '@tiptap/core'
import type { Node as ProseMirrorNode } from '@tiptap/pm/model'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'

// Block index and UTF-16 offsets within its inline content, including hard breaks.
export type GlossaryMentionRange = [blockIndex: number, from: number, to: number]

export type GlossaryActiveHighlight = {
  articleId: string
  source: 'linked' | 'found'
}

export type GlossaryHighlightSnapshot = {
  generation: number
  show: (ranges: GlossaryMentionRange[]) => boolean
}

export function savedGlossaryHighlightSnapshot(
  editor: Editor,
  doc: ProseMirrorNode,
  generation: number,
  signal?: AbortSignal,
): GlossaryHighlightSnapshot {
  return {
    generation,
    show: (ranges) => !signal?.aborted && !editor.isDestroyed && editor.state.doc === doc
      && setGlossaryMentionHighlight(editor, ranges),
  }
}

const highlightKey = new PluginKey<DecorationSet>('glossaryMentionHighlight')

export const GlossaryMentionHighlight = Extension.create({
  name: 'glossaryMentionHighlight',

  addProseMirrorPlugins() {
    return [new Plugin<DecorationSet>({
      key: highlightKey,
      state: {
        init: () => DecorationSet.empty,
        apply(transaction, previous) {
          if (transaction.docChanged) return DecorationSet.empty
          return transaction.getMeta(highlightKey) ?? previous
        },
      },
      props: {
        decorations: (state) => highlightKey.getState(state),
      },
    })]
  },
})

export function glossaryMentionDecorations(
  doc: ProseMirrorNode, ranges: GlossaryMentionRange[],
): DecorationSet | null {
  const blocks: { node: ProseMirrorNode; position: number }[] = []
  doc.forEach((node, position) => blocks.push({ node, position }))

  const decorations: Decoration[] = []
  for (const [blockIndex, from, to] of ranges) {
    const block = blocks[blockIndex]
    if (!block || (block.node.type.name !== 'paragraph' && block.node.type.name !== 'heading')
      || !Number.isInteger(from) || !Number.isInteger(to)
      || from < 0 || from >= to || to > block.node.content.size) return null
    const start = block.position + 1
    decorations.push(Decoration.inline(start + from, start + to, { class: 'glossaryMentionHighlight' }))
  }
  return DecorationSet.create(doc, decorations)
}

export function setGlossaryMentionHighlight(editor: Editor, ranges: GlossaryMentionRange[]): boolean {
  const current = highlightKey.getState(editor.state)
  if (current === undefined) return false
  if (!ranges.length && current === DecorationSet.empty) return true
  const decorations = glossaryMentionDecorations(editor.state.doc, ranges)
  if (!decorations) return false
  editor.view.dispatch(editor.state.tr.setMeta(highlightKey, decorations).setMeta('addToHistory', false))
  return true
}
