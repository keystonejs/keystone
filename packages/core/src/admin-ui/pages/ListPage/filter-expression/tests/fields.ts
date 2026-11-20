import { dateCondition, type DateComparison } from '../dates.ts'
import type { ExpressionField, FieldOperator, Operand } from '../types.ts'

const op = (sigil: string, operand: Operand, label: string, type: string): FieldOperator => ({
  sigil,
  operand,
  label,
  type,
})
const search = (key: string): ExpressionField => ({
  path: 'search',
  label: 'Search',
  kind: 'search',
  operators: [],
  resolve: (_, value) => ({ [key]: value }),
})
const relationshipOperators = [op('', 'value', 'is', 'is'), op('', 'list', 'is one of', 'in')]

export const authorFields: ExpressionField[] = [
  {
    path: 'name',
    label: 'Name',
    kind: 'text',
    operators: [op('', 'value', 'contains', 'contains'), op('=', 'value', 'is exactly', 'equals')],
    resolve: (type, value) => ({ name: { [type]: value } }),
  },
  {
    path: 'verified',
    label: 'Verified',
    kind: 'boolean',
    operators: [op('', 'value', 'is', 'equals')],
    resolve: (_, value) => ({ verified: { equals: value } }),
  },
  search('authorSearch'),
  {
    path: 'id',
    label: 'Author',
    kind: 'id',
    relationship: { listKey: 'Author', path: 'authors' },
    operators: [op('', 'value', 'is', 'is'), op('', 'list', 'is one of', 'in')],
    resolve: (type, id) => (type === 'in' ? { id: { in: id } } : { id: { equals: id } }),
  },
]

// Mirrors the operators fields.ts derives from the built-in controllers.
export const fields: ExpressionField[] = [
  {
    path: 'label',
    label: 'Label',
    kind: 'text',
    operators: [
      op('', 'value', 'contains', 'contains'),
      op('=', 'value', 'is exactly', 'equals'),
      op('starts_with(', 'value', 'starts with', 'startsWith'),
      op('ends_with(', 'value', 'ends with', 'endsWith'),
    ],
    resolve: (type, value) => ({ label: { [type]: value } }),
  },
  {
    path: 'status',
    label: 'Status',
    kind: 'select',
    options: [
      { label: 'Draft', value: 'draft' },
      { label: 'Published', value: 'published' },
      { label: 'In review', value: 'in review' },
    ],
    operators: [op('', 'value', 'is', 'in'), op('', 'list', 'is one of', 'in')],
    resolve: (_, value) => ({ status: { in: [value].flat() } }),
    resolveNull: () => ({ status: { equals: null } }),
  },
  {
    path: 'count',
    label: 'Count',
    kind: 'integer',
    operators: [
      op('', 'value', 'equals', 'equals'),
      op('>', 'value', 'greater than', 'gt'),
      op('>=', 'value', 'at least', 'gte'),
      op('<', 'value', 'less than', 'lt'),
      op('<=', 'value', 'at most', 'lte'),
      op('', 'range', 'between', 'between'),
    ],
    resolve: (type, value) =>
      type === 'between'
        ? { count: { gte: value[0], lte: value[1] } }
        : { count: { [type]: value } },
    resolveNull: () => ({ count: { equals: null } }),
  },
  {
    path: 'done',
    label: 'Done',
    kind: 'boolean',
    operators: [op('', 'value', 'is', 'equals')],
    resolve: (_, value) => ({ done: { equals: value } }),
  },
  {
    path: 'finishBy',
    label: 'Finish by',
    kind: 'date',
    operators: [
      op('', 'value', 'on', 'on'),
      op('', 'range', 'between', 'between'),
      op('>', 'value', 'after', 'after'),
      op('>=', 'value', 'on or after', 'onOrAfter'),
      op('<', 'value', 'before', 'before'),
      op('<=', 'value', 'on or before', 'onOrBefore'),
    ],
    resolve: (type, value) => ({
      finishBy: dateCondition(type as DateComparison, [value].flat() as string[]),
    }),
    resolveNull: () => ({ finishBy: { equals: null } }),
  },
  {
    path: 'author',
    label: 'Author',
    kind: 'relationship',
    fields: authorFields,
    relationship: { listKey: 'Author', path: 'authors' },
    operators: relationshipOperators,
    resolve: (type, value) => ({
      author: { id: type === 'in' ? { in: value } : { equals: value } },
    }),
    resolveNull: () => ({ author: null }),
    resolveNested: where =>
      Object.keys(where).length ? { author: where } : { NOT: { author: null } },
  },
  {
    path: 'tags',
    label: 'Tags',
    kind: 'many',
    fields: [
      {
        path: 'name',
        label: 'Name',
        kind: 'text',
        operators: [op('', 'value', 'contains', 'contains')],
        resolve: (type, value) => ({ name: { [type]: value } }),
      },
      search('tagSearch'),
      {
        path: 'id',
        label: 'Tag',
        kind: 'id',
        relationship: { listKey: 'Tag', path: 'tags' },
        operators: [op('', 'value', 'is', 'is'), op('', 'list', 'is one of', 'in')],
        resolve: (type, id) => (type === 'in' ? { id: { in: id } } : { id: { equals: id } }),
      },
    ],
    relationship: { listKey: 'Tag', path: 'tags' },
    operators: relationshipOperators,
    resolve: (type, value) => ({
      tags: { some: { id: type === 'in' ? { in: value } : { equals: value } } },
    }),
    resolveNested: where => ({ tags: { some: where } }),
  },
  search('search'),
  {
    path: 'id',
    label: 'Post',
    kind: 'id',
    relationship: { listKey: 'Post', path: 'posts' },
    operators: [op('', 'value', 'is', 'is'), op('', 'list', 'is one of', 'in')],
    resolve: (type, id) => (type === 'in' ? { id: { in: id } } : { id: { equals: id } }),
  },
]
