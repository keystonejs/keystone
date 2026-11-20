import type { FieldMeta, ListMeta } from '../../../../types/index.ts'
import { controller as text } from '../../../../fields/types/text/views/index.tsx'
import { controller as integer } from '../../../../fields/types/integer/views/index.tsx'
import { controller as float } from '../../../../fields/types/float/views/index.tsx'
import { controller as decimal } from '../../../../fields/types/decimal/views/index.tsx'
import { controller as bigint } from '../../../../fields/types/bigInt/views/index.tsx'
import { controller as checkbox } from '../../../../fields/types/checkbox/views/index.tsx'
import { controller as timestamp } from '../../../../fields/types/timestamp/views/index.tsx'
import { controller as select } from '../../../../fields/types/select/views/index.tsx'
import { dateCondition, type DateComparison } from './dates.ts'
import { getSearchFilter } from './search.ts'
import type { RelationshipController } from '../../../../fields/types/relationship/views/types.ts'
import type { ExpressionField, FieldOperator, Operand } from './types.ts'

function kindOf(field: FieldMeta): ExpressionField['kind'] | undefined {
  const controller = field.views.controller
  if (controller === text) return 'text'
  if (controller === integer) return 'integer'
  if (controller === float) return 'number'
  if (controller === decimal) return 'decimal'
  if (controller === bigint) return 'bigint'
  if (controller === checkbox) return 'boolean'
  if (controller === timestamp) return 'date'
  if (controller === select) return 'select'
}

const op = (sigil: string, operand: Operand, label: string, type: string): FieldOperator => ({
  sigil,
  operand,
  label,
  type,
})
// Value prefixes map onto the controllers' own filter types, so GraphQL
// conversion keeps each field type's semantics (case sensitivity, enums, …).
const comparisons: Record<string, FieldOperator> = {
  equals: op('', 'value', 'equals', 'equals'),
  gt: op('>', 'value', 'greater than', 'gt'),
  gte: op('>=', 'value', 'at least', 'gte'),
  lt: op('<', 'value', 'less than', 'lt'),
  lte: op('<=', 'value', 'at most', 'lte'),
}
const textOperators: Record<string, FieldOperator> = {
  contains_i: op('', 'value', 'contains', 'contains_i'),
  is_i: op('=', 'value', 'is exactly', 'is_i'),
  starts_with_i: op('starts_with(', 'value', 'starts with', 'starts_with_i'),
  ends_with_i: op('ends_with(', 'value', 'ends with', 'ends_with_i'),
}
const dateOperators = [
  op('', 'value', 'on', 'on'),
  op('', 'range', 'between', 'between'),
  op('>', 'value', 'after', 'after'),
  op('>=', 'value', 'on or after', 'onOrAfter'),
  op('<', 'value', 'before', 'before'),
  op('<=', 'value', 'on or before', 'onOrBefore'),
]

function searchField(list: ListMeta, lists: Record<string, ListMeta>): ExpressionField {
  return {
    path: 'search',
    label: 'Search',
    kind: 'search',
    operators: [],
    resolve(_, value: string) {
      if (!value.trim()) return {}
      return { OR: getSearchFilter(value, list, list.initialSearchFields, lists) }
    },
  }
}

// `id:a1`: an item of this list, shown as a pill; several are a list, `id:a1,a2`
// (in). Ids are quoted when they need it. Typing in the value searches the list
// to pick items (see idPicking in language.ts).
function idField(list: ListMeta): ExpressionField {
  const intIds = (list.fields.id.fieldMeta as { type?: string } | null)?.type === 'Int'
  const id = (value: string) => (intIds ? Number(value) : value)
  return {
    path: 'id',
    label: list.singular,
    kind: 'id',
    relationship: {
      listKey: list.key,
      path: list.path,
      labelField: list.labelField,
      // A related list's search fields may be the relationship's own.
      searchFields: list.initialSearchFields,
    },
    operators: [op('', 'value', 'is', 'is'), op('', 'list', 'is one of', 'in')],
    resolve: (type, value: string | string[]) =>
      type === 'in'
        ? { id: { in: (value as string[]).map(id) } }
        : { id: { equals: id(value as string) } },
  }
}

// Fields per list and search fields (a relationship can search its related
// list by its own fields), for each set of lists.
const cache = new WeakMap<Record<string, ListMeta>, Map<string, ExpressionField[]>>()

// A relationship's `fields` are the related list's, built when first used, so
// relationships nest to any depth, cycles included: `assignedTo:(tasks:(…))`.
export function getExpressionFields(
  list: ListMeta,
  lists: Record<string, ListMeta>
): ExpressionField[] {
  let built = cache.get(lists)
  if (!built) cache.set(lists, (built = new Map()))
  const cacheKey = `${list.key}\0${list.initialSearchFields.join(',')}`
  const cached = built.get(cacheKey)
  if (cached) return cached
  const result: ExpressionField[] = []
  built.set(cacheKey, result)
  for (const field of Object.values(list.fields)) {
    if (!field.isFilterable) continue
    const meta = field.fieldMeta as { refListKey?: string; many?: boolean } | null
    const key = field.key
    if (meta?.refListKey) {
      const related = lists[meta.refListKey]
      if (!related) continue
      const controller = field.controller as RelationshipController
      const intIds = (related.fields.id.fieldMeta as { type?: string } | null)?.type === 'Int'
      const id = (value: string) => (intIds ? Number(value) : value)
      const many = !!meta.many
      // Searches of the related list use this relationship's own search fields,
      // the same ones its select uses on the edit page.
      const searched = {
        ...related,
        initialSearchFields: controller.refSearchFields ?? related.initialSearchFields,
      }
      let nested: ExpressionField[] | undefined
      result.push({
        path: key,
        label: field.label,
        kind: many ? 'many' : 'relationship',
        get fields() {
          return (nested ??= getExpressionFields(searched, lists))
        },
        relationship: {
          listKey: related.key,
          path: related.path,
          searchFields: controller.refSearchFields,
          labelField: controller.refLabelField,
          sort: controller.selectSort,
        },
        operators: [op('', 'value', 'is', 'is'), op('', 'list', 'is one of', 'in')],
        resolve(type, value) {
          const ids = type === 'in' ? (value as string[]).map(id) : [id(value)]
          const match = { id: ids.length === 1 ? { equals: ids[0] } : { in: ids } }
          return { [key]: many ? { some: match } : match }
        },
        // To-many `key:()` is `some: {}`. To-one, Prisma treats an empty relation
        // filter as no filter, so matching the empty filter means "is set".
        resolveNull: many ? undefined : () => ({ [key]: null }),
        resolveNested: where =>
          many
            ? { [key]: { some: where } }
            : Object.keys(where).length
              ? { [key]: where }
              : { NOT: { [key]: null } },
      })
      continue
    }
    const kind = kindOf(field)
    const filter = field.controller.filter
    if (!kind || !filter) continue
    const types = Object.keys(filter.types)
    let operators: FieldOperator[]
    if (kind === 'date') operators = dateOperators
    else if (kind === 'text') operators = types.flatMap(type => textOperators[type] ?? [])
    else if (kind === 'select')
      operators = [op('', 'value', 'is', 'matches'), op('', 'list', 'is one of', 'matches')]
    else if (kind === 'boolean') operators = [op('', 'value', 'is', 'is')]
    else {
      operators = types.flatMap(type => comparisons[type] ?? [])
      if (types.includes('gte') && types.includes('lte'))
        operators.push(op('', 'range', 'between', 'between'))
    }
    const controller = field.controller as typeof field.controller & {
      options?: { label: string; value: string }[]
    }
    result.push({
      path: key,
      label: field.label,
      kind,
      operators,
      options: controller.options,
      resolve(type, value) {
        if (kind === 'date')
          return { [key]: dateCondition(type as DateComparison, [value].flat() as string[]) }
        if (kind === 'select') return filter.graphql({ type, value: [value].flat() })
        if (type === 'between') {
          const [from, to] = value as (string | number)[]
          return {
            AND: [
              filter.graphql({ type: 'gte', value: from }),
              filter.graphql({ type: 'lte', value: to }),
            ],
          }
        }
        return filter.graphql({ type, value })
      },
      resolveNull:
        'empty' in filter.types ? () => filter.graphql({ type: 'empty', value: null }) : undefined,
    })
  }
  result.push(searchField(list, lists), idField(list))
  return result
}
