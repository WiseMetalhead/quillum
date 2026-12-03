import { ApiError, apiRequest } from '../../api/client'
import type { SystemGlossaryCategory } from './GlossaryTypes'

export const glossaryAttributeKinds = [
  'text', 'number', 'date', 'boolean', 'choice', 'multipleChoice', 'article', 'articleList',
] as const

export type CustomGlossaryAttributeKind = (typeof glossaryAttributeKinds)[number]
export type GlossaryAttributeKind = CustomGlossaryAttributeKind | 'textOrArticle'
export type GlossaryAttributeLink = { id: string; title: string }
export type GlossaryAttributeOption = { id: string; name: string }

export type GlossaryAttributeDefinition = {
  id: string
  systemKey:
    | 'age' | 'race' | 'gender' | 'status' | 'occupation'
    | 'placeType' | 'world' | 'parentPlace'
    | 'raceType' | 'placeOfOrigin' | 'range'
    | 'organizationType' | 'organizationStatus' | 'leader' | 'headquarters'
    | 'floraType' | 'growingLocations' | 'faunaType' | 'distribution'
    | 'itemType' | 'owner' | null
  name: string
  kind: GlossaryAttributeKind
  hidden: boolean
  options: GlossaryAttributeOption[]
  targetCategoryKeys?: SystemGlossaryCategory[]
}

export type GlossaryAttributeValue =
  | string
  | number
  | boolean
  | string[]
  | GlossaryAttributeLink
  | GlossaryAttributeLink[]
  | { text: string }
  | { article: GlossaryAttributeLink }
  | null

export type GlossaryAttributeInput =
  | string | number | boolean | string[] | { text: string } | { articleId: string } | null

export type GlossaryAttributeField = GlossaryAttributeDefinition & {
  value: GlossaryAttributeValue
}

export type GlossaryAttributes = {
  revision: number
  fields: GlossaryAttributeField[]
}

export function glossaryAttributesPath(manuscriptId: string, articleId: string) {
  return `/api/manuscripts/${manuscriptId}/glossary/articles/${articleId}/attributes/`
}

export function categoryAttributesPath(manuscriptId: string, categoryId: string) {
  return `/api/manuscripts/${manuscriptId}/glossary/categories/${categoryId}/attributes/`
}

export function attributeRequest<Result>(path: string, method: 'POST' | 'PATCH' | 'DELETE', body?: object) {
  return apiRequest<Result>(path, { method, body: body && JSON.stringify(body) })
}

export function attributeError(error: unknown, t: (key: string) => string) {
  return error instanceof ApiError
    ? t(`errors.${error.code}`)
    : t(navigator.onLine ? 'glossary.attributes.requestFailed' : 'glossary.attributes.offline')
}

export function isGlossaryAttributeLink(value: unknown): value is GlossaryAttributeLink {
  return Boolean(value && typeof value === 'object' && 'id' in value && 'title' in value)
}

export function attributeInput(value: GlossaryAttributeValue): GlossaryAttributeInput {
  if (Array.isArray(value)) return value.map((item) => typeof item === 'string' ? item : item.id)
  if (isGlossaryAttributeLink(value)) return value.id
  if (value && typeof value === 'object' && 'article' in value) return { articleId: value.article.id }
  return value
}
