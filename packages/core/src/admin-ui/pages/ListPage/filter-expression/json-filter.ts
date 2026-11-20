import type { SyntaxNode } from '@lezer/common'
import { compileQuery } from './compiler.ts'
import { formatValue } from './language.ts'
import { children, syntaxTree } from './syntax.ts'
import { withOperator, type ExpressionField } from './types.ts'

export type InputTypeRef = { kind: string; name: string | null; ofType?: InputTypeRef | null }
export type InputType = {
  kind: string
  name: string
  inputFields?: { name: string; type: InputTypeRef }[] | null
  enumValues?: { name: string }[] | null
}

export function isFilterObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

export function validInput(
  value: unknown,
  type: InputTypeRef,
  types: ReadonlyMap<string, InputType>
): boolean {
  if (type.kind === 'NON_NULL')
    return (
      value !== null &&
      value !== undefined &&
      !!type.ofType &&
      validInput(value, type.ofType, types)
    )
  if (value === null || value === undefined) return true
  if (type.kind === 'LIST')
    return (
      !!type.ofType &&
      (Array.isArray(value) ? value : [value]).every(value =>
        validInput(value, type.ofType!, types)
      )
    )
  const definition = type.name ? types.get(type.name) : undefined
  if (type.kind === 'INPUT_OBJECT') {
    if (!isFilterObject(value) || !definition?.inputFields) return false
    const fields = new Map(definition.inputFields.map(field => [field.name, field.type]))
    return (
      Object.entries(value).every(
        ([key, value]) => fields.has(key) && validInput(value, fields.get(key)!, types)
      ) &&
      definition.inputFields.every(
        field =>
          field.type.kind !== 'NON_NULL' ||
          (Object.hasOwn(value, field.name) && value[field.name] !== null)
      )
    )
  }
  if (type.kind === 'ENUM')
    return (
      typeof value === 'string' && !!definition?.enumValues?.some(option => option.name === value)
    )
  switch (type.name) {
    case 'String':
      return typeof value === 'string'
    case 'Boolean':
      return typeof value === 'boolean'
    case 'Int':
      return (
        typeof value === 'number' &&
        Number.isInteger(value) &&
        value >= -2147483648 &&
        value <= 2147483647
      )
    case 'Float':
      return typeof value === 'number' && Number.isFinite(value)
    case 'ID':
      return typeof value === 'string' || (typeof value === 'number' && Number.isInteger(value))
    case 'DateTime':
      return (
        typeof value === 'string' &&
        /^\d{4}-\d\d-\d\dT/.test(value) &&
        Number.isFinite(Date.parse(value))
      )
    case 'Decimal':
      return typeof value === 'string' && /^-?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(value)
    case 'BigInt':
      return typeof value === 'string' && /^-?\d+$/.test(value)
    default:
      return (
        type.kind === 'SCALAR' &&
        (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean')
      )
  }
}

// Paste adapter only: the filter syntax never consumes GraphQL filter JSON.
// Candidates are checked through the actual field adapters, so case sensitivity,
// nulls and custom controller semantics cannot silently change in conversion.
export function filterToExpression(
  where: Record<string, unknown>,
  fields: ExpressionField[]
): string | undefined {
  function equal(a: unknown, b: unknown): boolean {
    if (a === b) return true
    if (Array.isArray(a) || Array.isArray(b))
      return (
        Array.isArray(a) &&
        Array.isArray(b) &&
        a.length === b.length &&
        a.every((value, i) => equal(value, b[i]))
      )
    if (!isFilterObject(a) || !isFilterObject(b)) return false
    const keys = Object.keys(a).filter(key => a[key] !== undefined)
    return (
      keys.length === Object.keys(b).filter(key => b[key] !== undefined).length &&
      keys.every(key => Object.hasOwn(b, key) && equal(a[key], b[key]))
    )
  }
  const matches = (expression: string, available: ExpressionField[], expected: unknown) => {
    try {
      return equal(compileQuery(expression, available), expected)
    } catch {
      return false
    }
  }
  function values(value: unknown): unknown[] {
    if (isFilterObject(value)) return Object.values(value).flatMap(values)
    return [value]
  }
  const elements = (expression: string): SyntaxNode[] => {
    const or = syntaxTree(expression).topNode.getChild('OrExpression')
    return or
      ? children(or).flatMap(child => (child.name === 'AndExpression' ? children(child) : [child]))
      : []
  }
  // A single element can be negated or joined as is; anything else is grouped.
  const single = (expression: string) => elements(expression).length === 1
  const group = (expression: string) => (single(expression) ? expression : `(${expression})`)
  const asValue = (value: unknown) =>
    typeof value === 'string'
      ? formatValue(value)
      : typeof value === 'number' || typeof value === 'boolean'
        ? String(value)
        : undefined

  function term(field: ExpressionField, value: unknown, available: ExpressionField[]) {
    const expected = { [field.path]: value }
    // Related items are nested `key:(id:a1)` filters, written by render().
    const asText = (value: unknown) =>
      field.kind === 'id'
        ? typeof value === 'string' || typeof value === 'number'
          ? formatValue(String(value))
          : undefined
        : field.relationship
          ? undefined
          : asValue(value)
    const candidates: string[] = [`${field.path}:null`]
    if (field.fields && isFilterObject(value)) {
      const inner = field.kind === 'many' ? value.some : value
      if (isFilterObject(inner)) {
        const nested = Object.keys(inner).length ? render(inner, field.fields) : ''
        if (nested !== undefined) candidates.push(`${field.path}:(${nested})`)
      }
      // none(x) = not some(x), and every(x) = not some(not x). These compile to
      // the equivalent NOT forms, so they are returned rather than compared.
      const keys = Object.keys(value)
      if (
        field.kind === 'many' &&
        keys.length === 1 &&
        (keys[0] === 'none' || keys[0] === 'every')
      ) {
        const inner = value[keys[0]]
        if (!isFilterObject(inner)) return
        // none({}) has no related items; every({}) holds for everything.
        if (!Object.keys(inner).length) return keys[0] === 'none' ? `-${field.path}:()` : undefined
        const nested = render(inner, field.fields)
        if (!nested) return
        return `-${field.path}:(${keys[0] === 'every' ? `-${group(nested)}` : nested})`
      }
    }
    const scalars = values(value)
    for (const operator of field.operators) {
      if (operator.operand === 'value')
        for (const candidate of scalars) {
          const text = asText(candidate)
          if (text !== undefined)
            candidates.push(`${field.path}:${withOperator(operator.sigil, text)}`)
          if (Array.isArray(candidate) && candidate.length === 1) {
            const text = asText(candidate[0])
            if (text !== undefined)
              candidates.push(`${field.path}:${withOperator(operator.sigil, text)}`)
          }
        }
      if (operator.operand === 'list')
        for (const candidate of scalars) {
          if (!Array.isArray(candidate) || candidate.length < 2) continue
          const texts = candidate.map(asText)
          if (texts.every(text => text !== undefined))
            candidates.push(
              `${field.path}:${texts.map(text => withOperator(operator.sigil, text)).join(',')}`
            )
        }
    }
    return candidates.find(candidate => matches(candidate, available, expected))
  }

  function render(
    object: Record<string, unknown>,
    available: ExpressionField[]
  ): string | undefined {
    const parts: string[] = []
    for (const [key, value] of Object.entries(object)) {
      if (['AND', 'OR', 'NOT'].includes(key)) {
        const items = (Array.isArray(value) ? value : [value]).map(value =>
          isFilterObject(value) ? render(value, available) : undefined
        )
        if (!items.length || items.some(item => item === undefined)) return
        const rendered = items as string[]
        if (key === 'AND') parts.push(...rendered.map(group))
        else if (key === 'NOT') parts.push(...rendered.map(item => `-${group(item)}`))
        else parts.push(`(${rendered.map(group).join(' OR ')})`)
        continue
      }
      const field = available.find(field => field.path === key && field.kind !== 'search')
      if (!field) return
      const rendered = term(field, value, available)
      if (rendered) {
        parts.push(rendered)
        continue
      }
      // Several predicates on one field, e.g. { gte, lte }.
      if (!isFilterObject(value) || field.fields) return
      const entries = Object.entries(value).filter(([key]) => key !== 'mode')
      if (entries.length < 2) return
      for (const [predicate, child] of entries) {
        const one = term(
          field,
          { [predicate]: child, ...(value.mode === undefined ? {} : { mode: value.mode }) },
          available
        )
        if (!one) return
        parts.push(one)
      }
    }
    if (!parts.length) return
    // A lone OR group needs no parentheses.
    if (parts.length === 1 && parts[0].startsWith('(') && !single(parts[0].slice(1, -1)))
      return parts[0].slice(1, -1)
    return parts.join(' ')
  }
  return render(where, fields)
}
