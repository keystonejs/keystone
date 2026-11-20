import type { SyntaxNode } from '@lezer/common'
import { children, syntaxError, syntaxTree, text } from './syntax.ts'
import { ExpressionError, findOperator, type ExpressionField, type Operand } from './types.ts'
import { stringParts } from './strings.ts'

type Where = Record<string, unknown>
const and = (parts: Where[]) => (parts.length === 1 ? parts[0] : parts.length ? { AND: parts } : {})

// Semantic validation and GraphQL conversion are separate from parsing: the
// grammar knows nothing about fields, and recovered syntax never compiles.
export function compileQuery(source: string, fields: ExpressionField[]): Where {
  const root = syntaxTree(source).topNode
  const error = syntaxError(root, source)
  if (error) throw error
  return compileNode(source, root, fields)
}

export function compileNode(source: string, root: SyntaxNode, fields: ExpressionField[]): Where {
  const fail = (message: string, node: { from: number; to: number }): never => {
    throw new ExpressionError(message, node.from, node.to)
  }
  const search = (phrase: string, node: SyntaxNode, available: ExpressionField[]) => {
    const field = available.find(field => field.kind === 'search')
    if (!field) return fail('Search is unavailable here.', node)
    return field.resolve('search', phrase)
  }
  const searchText = (node: SyntaxNode) => {
    const token = node.firstChild!
    return token.name === 'String' ? string(token) : text(source, token)
  }
  function string(node: SyntaxNode): string {
    const raw = text(source, node)
    const parts = stringParts(raw)
    if (parts?.closed) return raw.slice(parts.contentFrom, parts.contentTo)
    return fail(`Close this text with "${'#'.repeat(parts?.hashes ?? 0)}.`, node)
  }

  function visit(node: SyntaxNode, available: ExpressionField[]): Where {
    switch (node.name) {
      case 'Query':
      case 'Group':
      case 'NestedQuery': {
        const inner = node.getChild('OrExpression')
        // `key:()` matches the empty filter (any related item); a bare `()` means nothing.
        if (node.name === 'Group' && !inner?.firstChild)
          return fail('Add a filter inside the parentheses.', node)
        return inner ? visit(inner, available) : {}
      }
      case 'OrExpression': {
        const items = children(node)
        if (!items.some(item => item.name === 'Or'))
          return items[0] ? visit(items[0], available) : {}
        const parts: Where[] = []
        items.forEach((item, i) => {
          if (item.name === 'Or') {
            if (items[i - 1]?.name !== 'AndExpression' || items[i + 1]?.name !== 'AndExpression')
              fail('Add a filter on both sides of OR.', item)
            return
          }
          // Mixing OR with other filters at one level needs explicit grouping.
          // Adjacent words are one search phrase, so they count as one.
          const elements = children(item).filter(
            (child, j, all) => !(child.name === 'Search' && all[j - 1]?.name === 'Search')
          )
          if (elements.length > 1)
            fail('Add parentheses to combine OR with other filters: (a OR b) c.', item)
          parts.push(visit(item, available))
        })
        return { OR: parts }
      }
      case 'AndExpression': {
        const parts: Where[] = []
        const phrase: string[] = []
        let phraseNode: SyntaxNode | undefined
        for (const child of children(node)) {
          if (child.name === 'Search') {
            phrase.push(searchText(child))
            phraseNode ??= child
          } else parts.push(visit(child, available))
        }
        const joined = phrase.join(' ').trim()
        if (joined) parts.unshift(search(joined, phraseNode!, available))
        return and(parts)
      }
      case 'Negation': {
        const target = children(node).find(child => child.name !== 'Minus')
        if (!target) return fail('Add a filter after -.', node)
        if (target.name === 'Search') {
          const phrase = searchText(target)
          return phrase.trim() ? { NOT: search(phrase, target, available) } : {}
        }
        return { NOT: visit(target, available) }
      }
      case 'Term':
        return term(node, available)
      case 'Picker':
        return fail('Pick an item from the list, or remove the #( ).', node)
      case 'ItemRef': {
        const id = text(source, node).slice(1)
        const field = available.find(field => field.kind === 'id')
        if (!field) return fail('Items cannot be referenced here.', node)
        if (!id) return fail('Pick an item after #.', node)
        return field.resolve('is', id)
      }
    }
    return fail('Finish this filter.', node)
  }

  function term(node: SyntaxNode, available: ExpressionField[]): Where {
    const key = node.getChild('Key')!
    const path = text(source, key)
    const field = available.find(
      field => field.path === path && field.kind !== 'search' && field.kind !== 'id'
    )
    if (!field)
      return fail(
        `There is no ${path} filter. To search for text containing a colon, put it in quotes.`,
        key
      )
    const value = node.getChild('TermValue')
    if (!value) return fail(`Enter a value for ${field.label}.`, node)

    const nested = value.getChild('NestedQuery')
    if (nested) {
      if (!field.resolveNested || !field.fields)
        return fail(`${field.label} has no related items to filter.`, nested)
      return field.resolveNested(visit(nested, field.fields))
    }

    const list = value.getChild('ValueList')
    const entries = list?.getChildren('Entry') ?? []
    if (!list || !entries.length) return fail(`Enter a value for ${field.label}.`, value)
    if (list.lastChild?.name === 'ValueComma')
      fail('Add a value after the comma, or remove it.', list.lastChild)
    for (const comma of list.getChildren('ValueComma'))
      if (comma.nextSibling?.name === 'ValueComma') fail('Remove the extra comma.', comma)

    const parsed = entries.map(entry => parseEntry(field, entry))
    if (field.kind === 'relationship' || field.kind === 'many') return related(field, parsed)
    // A comma means "or, on this field". Plain values use the field's list
    // operator when it has one (`in: [...]`); anything else is an OR.
    const plain = parsed.every(entry => !entry.sigil && !entry.range && !entry.isNull)
    const listOperator = parsed.length > 1 && plain ? findOperator(field, '', 'list') : undefined
    if (listOperator) {
      const values = parsed.map(entry => parseValue(field, entry.raw[0]))
      return attempt(() => field.resolve(listOperator.type, values), value)
    }
    const parts = parsed.map(entry => condition(field, entry))
    return parts.length === 1 ? parts[0] : { OR: parts }
  }

  type Raw = { node: SyntaxNode; quoted: boolean; text: string }
  type Entry = {
    node: SyntaxNode
    sigil: string
    sigilNode: SyntaxNode | null
    range: boolean
    raw: Raw[]
    isNull: boolean
  }
  function parseEntry(field: ExpressionField, node: SyntaxNode): Entry {
    const call = node.getChild('Call')
    const sigilNode = call?.getChild('CallOpen') ?? node.getChild('Sigil')
    const sigil = sigilNode ? text(source, sigilNode) : ''
    const range = node.getChild('Range')
    const items = (range ?? call ?? node).getChildren('Item')
    if (!items.length)
      fail(
        call
          ? `Enter a value inside ${sigil})`
          : sigil
            ? `Enter a value after ${sigil}.`
            : `Enter a value for ${field.label}.`,
        node
      )
    if (range && items.length < 2) fail('Add the end of the range after ..', range)
    const raw = items.map(item => {
      const token = item.firstChild!
      if (token.name === 'Picker') fail('Pick an item from the list, or remove the #( ).', token)
      return {
        node: item,
        quoted: token.name === 'ValueString',
        text: token.name === 'ValueString' ? string(token) : text(source, token),
      }
    })
    const isNull = !sigil && !range && !raw[0].quoted && raw[0].text === 'null'
    return { node, sigil, sigilNode, range: !!range, raw, isNull }
  }

  function attempt(resolve: () => Where, node: SyntaxNode): Where {
    try {
      return resolve()
    } catch (error) {
      return fail(error instanceof Error ? error.message : 'Invalid value.', node)
    }
  }

  // One entry: a value or range with an optional prefix, or null.
  function condition(field: ExpressionField, entry: Entry): Where {
    if (entry.isNull) {
      if (!field.resolveNull) return fail(`${field.label} is never empty.`, entry.node)
      return field.resolveNull()
    }
    const operand: Operand = entry.range ? 'range' : 'value'
    const operator = findOperator(field, entry.sigil, operand)
    if (!operator)
      return fail(unsupported(field, entry.sigil, operand), entry.sigilNode ?? entry.node)
    const values = entry.raw.map(item => parseValue(field, item))
    return attempt(
      () => field.resolve(operator.type, operand === 'value' ? values[0] : values),
      entry.node
    )
  }

  // `#id` values pick items; any other value searches the related list with
  // the relationship's own search fields. Several values match any of them.
  function related(field: ExpressionField, entries: Entry[]): Where {
    const ids: string[] = []
    const parts: Where[] = []
    for (const entry of entries) {
      if (entry.sigilNode)
        return fail(
          `${field.label} can't be compared with ${operatorName(entry.sigil)}.`,
          entry.sigilNode
        )
      if (entry.range) return fail(`${field.label} can't take a range.`, entry.node)
      const item = entry.raw[0]
      if (entry.isNull) {
        if (field.kind === 'many')
          return fail(
            `${field.label} is a list of items: use ${field.path}:() for any, -${field.path}:() for none.`,
            item.node
          )
        parts.push(field.resolveNull!())
        continue
      }
      if (item.node.firstChild?.name === 'RefValue') {
        if (!item.text.slice(1)) fail('Pick an item after #.', item.node)
        ids.push(item.text.slice(1))
        continue
      }
      if (!item.text.trim()) fail(`Enter a value for ${field.label}.`, item.node)
      const search = field.fields?.find(field => field.kind === 'search')
      if (!search || !field.resolveNested)
        fail(`Pick ${field.label.toLowerCase()} items with # here.`, item.node)
      parts.push(field.resolveNested!(search!.resolve('search', item.text)))
    }
    if (ids.length)
      parts.unshift(field.resolve(ids.length > 1 ? 'in' : 'is', ids.length > 1 ? ids : ids[0]))
    return parts.length === 1 ? parts[0] : { OR: parts }
  }

  function parseValue(
    field: ExpressionField,
    item: { node: SyntaxNode; quoted: boolean; text: string }
  ): unknown {
    const { node, quoted, text: value } = item
    // Quoted text is literal, including "" (e.g. `title:=""` for an empty title).
    if (!value && !quoted) return fail(`Enter a value for ${field.label}.`, node)
    switch (field.kind) {
      case 'boolean':
        if (quoted || (value !== 'true' && value !== 'false'))
          fail(`${field.label} is true or false.`, node)
        return value === 'true'
      case 'integer':
      case 'number': {
        const number = Number(value)
        if (quoted || !value.trim() || !Number.isFinite(number)) fail('Enter a number.', node)
        if (
          field.kind === 'integer' &&
          (!Number.isInteger(number) || number < -2147483648 || number > 2147483647)
        )
          fail('Enter a whole number.', node)
        return number
      }
      case 'decimal':
        if (!/^-?(?:\d+\.?\d*|\.\d+)$/.test(value)) fail('Enter a decimal number.', node)
        return value
      case 'bigint':
        if (!/^-?\d+$/.test(value)) fail('Enter a whole number.', node)
        return value
      case 'select': {
        // Accept an option's value, or its label in any case.
        const option =
          field.options?.find(option => option.value === value) ??
          field.options?.find(option => option.label.toLowerCase() === value.toLowerCase())
        if (!option)
          fail(
            `Choose one of: ${(field.options ?? []).map(option => option.value).join(', ')}.`,
            node
          )
        return option!.value
      }
      default:
        return value
    }
  }
  return visit(root, fields)
}

// How an operator is named in messages: `>=`, or a function as `starts_with()`.
const operatorName = (sigil: string) => (sigil.endsWith('(') ? `${sigil})` : sigil)

function unsupported(field: ExpressionField, sigil: string, operand: Operand) {
  const shape =
    operand === 'range' ? 'a range' : operand === 'list' ? 'several values' : 'one value'
  if (sigil && !field.operators.some(op => op.sigil === sigil))
    return `${field.label} can't be compared with ${operatorName(sigil)}.`
  return `${field.label} can't take ${shape}${sigil ? ` with ${operatorName(sigil)}` : ''}.`
}
