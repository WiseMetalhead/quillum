import type { ManuscriptAccessMode, WorkspaceSearchResult } from '../../types'

export const AUTHOR_WORKSPACE_SEARCH_KINDS: ReadonlyArray<WorkspaceSearchResult['kind']> = [
  'manuscript',
  'document',
  'note',
  'glossaryArticle',
]

export const EDITOR_WORKSPACE_SEARCH_KINDS: ReadonlyArray<WorkspaceSearchResult['kind']> = [
  'manuscript',
  'document',
]

export type WorkspaceSearchSource = {
  endpoint: string
  accessMode: ManuscriptAccessMode
}

const ownerSource: WorkspaceSearchSource = {
  endpoint: '/api/manuscripts/dashboard/search/',
  accessMode: 'owner',
}

const editorSource: WorkspaceSearchSource = {
  endpoint: '/api/editor/workspace/search/',
  accessMode: 'editor',
}

export const OWNER_SEARCH_SOURCES = [ownerSource]
export const EDITOR_SEARCH_SOURCES = [editorSource]
export const COMBINED_SEARCH_SOURCES = [ownerSource, editorSource]

export function mergeWorkspaceSearchResults(responses: readonly PromiseSettledResult<readonly WorkspaceSearchResult[]>[]) {
  const matches = new Map<string, WorkspaceSearchResult>()
  let failures = 0

  for (const response of responses) {
    if (response.status === 'rejected') {
      failures += 1
      continue
    }
    for (const result of response.value) {
      const key = `${result.kind}:${result.id}`
      if (!matches.has(key)) matches.set(key, result)
    }
  }

  const failure: 'all' | 'partial' | null = failures === 0 ? null : failures === responses.length ? 'all' : 'partial'
  return { results: [...matches.values()], failure }
}
