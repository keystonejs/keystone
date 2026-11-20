// How a term's value is written: `key:a`, `key:a,b` or `key:a..b`.
export type Operand = 'value' | 'list' | 'range'

// An operator is a value prefix (`>=`, `=`, … or '' for none) plus the value's
// shape. A prefix ending in `(` is a function, closed by `)` after the value:
// `starts_with("Re")`. Negation is never an operator: it is the `-` prefix on a
// term.
export type FieldOperator = {
  sigil: string
  operand: Operand
  label: string
  type: string
}

export type ExpressionField = {
  path: string
  label: string
  kind:
    | 'text'
    | 'number'
    | 'integer'
    | 'boolean'
    | 'date'
    | 'decimal'
    | 'bigint'
    | 'select'
    | 'relationship'
    | 'many'
    | 'search'
    // The list's own items, for `#id` on its own. Never a `key:`.
    | 'id'
  // Fields of the related list, for nested `key:(…)` filters and searches.
  fields?: ExpressionField[]
  relationship?: {
    listKey: string
    path?: string
    searchFields?: string[]
    labelField?: string
    sort?: { field: string; direction: 'ASC' | 'DESC' } | null
  }
  options?: { label: string; value: string }[]
  operators: FieldOperator[]
  resolve: (type: string, value: any) => Record<string, unknown>
  // `key:null`. Fields without it are never empty.
  resolveNull?: () => Record<string, unknown>
  // `key:(…)`: to-one relationships match the related item, to-many match some.
  resolveNested?: (where: Record<string, unknown>) => Record<string, unknown>
}

export class ExpressionError extends Error {
  constructor(
    message: string,
    readonly start: number,
    readonly end: number
  ) {
    super(message)
  }
}

export type HighlightToken = {
  text: string
  start: number
  end: number
  role: 'field' | 'operator' | 'keyword' | 'value' | 'punctuation' | 'search'
  field?: ExpressionField
}

// An entry's text: its value, with the operator's prefix (and `)` for a function).
export function withOperator(sigil: string, value: string) {
  return sigil.endsWith('(') ? `${sigil}${value})` : sigil + value
}

export function findOperator(field: ExpressionField, sigil: string, operand: Operand) {
  return field.operators.find(op => op.sigil === sigil && op.operand === operand)
}
