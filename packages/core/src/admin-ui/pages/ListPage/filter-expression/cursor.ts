import type { SyntaxNode } from '@lezer/common'
import { children, syntaxTree, text, walk } from './syntax.ts'
import type { ExpressionField } from './types.ts'
import { stringParts, stringValue } from './strings.ts'

export type Range = { from: number; to: number }
export type TermInfo = Range & {
  node: SyntaxNode
  key: SyntaxNode
  colon: SyntaxNode | null
  field?: ExpressionField
  // Fields available where the term is written.
  fields: ExpressionField[]
  value: SyntaxNode | null
  // Comma-separated entries, each with its own prefix and one value or a range.
  entries: EntryInfo[]
  // Every value item, across entries.
  items: SyntaxNode[]
  nested: SyntaxNode | null
}
export type EntryInfo = Range & {
  node: SyntaxNode
  // The value's prefix: `>=`, or a function's `name(`.
  sigil: SyntaxNode | null
  // A function's closing `)`.
  close: SyntaxNode | null
  range: SyntaxNode | null
  items: SyntaxNode[]
}
export type DateContext = Range & {
  field: ExpressionField
  // Whether the picker chooses a range (no comparison prefix) or one date.
  range: boolean
  values: string[]
  cursor: number
}
export type Reference = Range & { field: ExpressionField; id: string; listKey: string }

export type CursorContext = Range & {
  source: string
  cursor: number
  // element: a search word or a new term; key: a term's field name;
  // value: after a term's colon; string: inside quoted text.
  kind: 'element' | 'key' | 'value' | 'string'
  fields: ExpressionField[]
  field?: ExpressionField
  term?: TermInfo
  // The list entry at the caret; none in an empty slot (after `:` or `,`).
  entry?: EntryInfo
  item?: SyntaxNode
  prefix: string
  // The element is already preceded by `-`.
  negated: boolean
  // A finished element comes before the cursor, so OR may follow.
  afterElement: boolean
  // An empty value slot (`key:`) that needs completing.
  required: boolean
  date?: DateContext
  reference?: Reference
  // A term with values ending just before the caret, across only whitespace.
  previous?: TermInfo
  // The relationship whose nested filter `key:(…)` the caret is in.
  owner?: ExpressionField
  // The `#(…)` picker the caret is in: its query picks an item of this field.
  picking?: Range & { field: ExpressionField }
  // The caret is in a `#…` item reference: suggest items of this field's list,
  // searching for the text after `#`.
  pick?: Range & { field: ExpressionField; search: string }
}

// Whether the caret is in the text of the string starting at `from`, between
// its delimiters (or anywhere after the opening one, while it's unclosed).
function inString(source: string, from: number, cursor: number) {
  const parts = stringParts(source, from)
  return !!parts && cursor >= parts.contentFrom && (!parts.closed || cursor <= parts.contentTo)
}

export function itemText(source: string, item: SyntaxNode) {
  const token = item.firstChild ?? item
  const raw = text(source, token)
  return token.name === 'ValueString' ? stringValue(raw) : raw
}

export type DocumentContext = {
  source: string
  terms: TermInfo[]
  references: Reference[]
  // Nested queries and the fields they filter.
  scopes: (Range & {
    fields: ExpressionField[]
    owner?: ExpressionField
    // A `#(…)` picker: the field whose item is picked, and the whole `#(…)`.
    picking?: Range & { field: ExpressionField }
  })[]
}
// Inside `#(…)`: the picked list's filters and search, but not `#` itself.
const pickerFields = (fields: ExpressionField[]) => fields.filter(field => field.kind !== 'id')

const documents = new WeakMap<ExpressionField[], Map<string, DocumentContext>>()
export function documentContext(source: string, fields: ExpressionField[]): DocumentContext {
  let cache = documents.get(fields)
  if (!cache) documents.set(fields, (cache = new Map()))
  const cached = cache.get(source)
  if (cached) return cached
  const document: DocumentContext = { source, terms: [], references: [], scopes: [] }
  function visit(node: SyntaxNode, available: ExpressionField[]) {
    if (node.name === 'Term') {
      const key = node.getChild('Key')!
      const field = available.find(
        field => field.path === text(source, key) && field.kind !== 'search' && field.kind !== 'id'
      )
      const value = node.getChild('TermValue')
      const entries: EntryInfo[] = (value?.getChild('ValueList')?.getChildren('Entry') ?? []).map(
        entry => {
          const range = entry.getChild('Range')
          // A function (`starts_with(…)`) is a prefix closed by `)`.
          const call = entry.getChild('Call')
          return {
            node: entry,
            from: entry.from,
            to: entry.to,
            sigil: call?.getChild('CallOpen') ?? entry.getChild('Sigil'),
            close: call?.getChild('CloseParen') ?? null,
            range,
            items: (range ?? call ?? entry).getChildren('Item'),
          }
        }
      )
      const nested = value?.getChild('NestedQuery') ?? null
      const term: TermInfo = {
        node,
        from: node.from,
        to: node.to,
        key,
        colon: node.getChild('Colon'),
        field,
        fields: available,
        value: value ?? null,
        entries,
        items: entries.flatMap(entry => entry.items),
        nested,
      }
      document.terms.push(term)
      if (field?.relationship && !nested)
        for (const item of term.items) {
          if (item.firstChild?.name !== 'RefValue') continue
          const id = text(source, item).slice(1)
          if (id)
            document.references.push({
              from: item.from,
              to: item.to,
              field,
              id,
              listKey: field.relationship.listKey,
            })
        }
      for (const item of term.items) {
        const picker = item.getChild('Picker')
        if (picker && field?.fields) visitPicker(picker, field, field.fields)
      }
      if (nested) {
        const open = nested.getChild('NestedOpen')!
        const close = nested.getChild('CloseParen')
        const inner = field?.fields ?? []
        document.scopes.push({
          from: open.to,
          to: close?.from ?? nested.to,
          fields: inner,
          owner: field,
        })
        for (const child of children(nested)) visit(child, inner)
      }
      return
    }
    if (node.name === 'Picker') {
      const field = available.find(field => field.kind === 'id')
      if (field) visitPicker(node, field, available)
      return
    }
    if (node.name === 'ItemRef') {
      const field = available.find(field => field.kind === 'id')
      const id = text(source, node).slice(1)
      if (field?.relationship && id)
        document.references.push({
          from: node.from,
          to: node.to,
          field,
          id,
          listKey: field.relationship.listKey,
        })
      return
    }
    for (const child of children(node)) visit(child, available)
  }
  function visitPicker(node: SyntaxNode, field: ExpressionField, available: ExpressionField[]) {
    const open = node.firstChild!
    const close = node.getChild('CloseParen')
    const inner = pickerFields(available)
    document.scopes.push({
      from: open.to,
      to: close?.from ?? node.to,
      fields: inner,
      picking: { field, from: node.from, to: node.to },
    })
    for (const child of children(node)) visit(child, inner)
  }
  visit(syntaxTree(source).topNode, fields)
  cache.set(source, document)
  if (cache.size > 16) cache.delete(cache.keys().next().value!)
  return document
}

function tokenAt(source: string, cursor: number) {
  // The leaf containing or ending at the cursor; one starting there only when
  // nothing ends there (in `(jan|)` the caret is on `jan`, not `)`).
  let found: SyntaxNode | undefined
  walk(syntaxTree(source).topNode, node => {
    if (node.to < cursor || node.from > cursor) return false
    if (node.firstChild || node.to <= node.from) return
    if (node.from < cursor || !found) found = node
  })
  return found
}

export function resolveCursor(
  source: string,
  cursor: number,
  fields: ExpressionField[],
  selection?: Range
): CursorContext {
  const document = documentContext(source, fields)
  const scope = document.scopes
    .filter(scope => scope.from <= cursor && cursor <= scope.to)
    .sort((a, b) => a.to - a.from - (b.to - b.from))[0]
  const available = scope?.fields ?? fields
  const owner = scope?.owner
  const picking = scope?.picking
  const before = source.slice(0, cursor)
  const result: CursorContext = {
    source,
    cursor,
    kind: 'element',
    fields: available,
    from: cursor,
    to: cursor,
    prefix: '',
    negated: before.endsWith('-') && !/\S-$/.test(before),
    afterElement: false,
    required: false,
    owner,
    picking,
  }
  if (selection && selection.from !== selection.to) {
    result.reference = document.references.find(
      ref => ref.from === selection.from && ref.to === selection.to
    )
  }

  // Terms are innermost-first so a nested term wins over its parent.
  const term = document.terms
    .filter(term => term.from <= cursor && cursor <= term.to)
    // Not when the caret is inside a nested filter or picker within the term.
    .filter(
      term =>
        !document.scopes.some(
          scope =>
            scope.from <= cursor &&
            cursor <= scope.to &&
            scope.from > term.from &&
            scope.to <= term.to
        )
    )
    .at(-1)
  if (term) {
    result.term = term
    result.field = term.field
    result.fields = term.fields
    if (cursor <= term.key.to) {
      result.kind = 'key'
      result.from = term.key.from
      result.to = term.key.to
      result.prefix = source.slice(term.key.from, cursor)
      result.negated = term.node.parent?.name === 'Negation'
      return result
    }
    result.kind = 'value'
    const start = term.colon?.to ?? term.key.to
    const entry = term.entries.find(entry => entry.from <= cursor && cursor <= entry.to)
    result.entry = entry
    const sigil = entry?.sigil
    // The caret right after a prefix is in the value; inside it edits the prefix.
    if (sigil && cursor < sigil.to) {
      result.from = entry.from
      result.to = sigil.to
      result.prefix = source.slice(entry.from, cursor)
    } else {
      const item = entry?.items.find(item => item.from <= cursor && cursor <= item.to)
      result.item = item
      result.from = item?.from ?? cursor
      result.to = item?.to ?? cursor
      result.prefix = item ? source.slice(item.from, cursor) : ''
      if (item?.firstChild?.name === 'ValueString' && term.field?.kind !== 'select') {
        if (inString(source, item.from, cursor)) result.kind = 'string'
      }
    }
    // An empty value slot: after the colon or prefix, or after a comma or `..`.
    if (result.item?.firstChild?.name === 'RefValue' && term.field?.relationship)
      result.pick = {
        field: term.field,
        from: result.item.from,
        to: result.item.to,
        search: source.slice(result.item.from + 1, cursor),
      }
    // An empty value slot: after the colon, a prefix, a comma or `..`.
    result.required =
      !term.nested &&
      !result.item &&
      result.kind === 'value' &&
      (!entry || !entry.items.length || /(,|\.\.)$/.test(source.slice(start, cursor)))
    if (term.field?.kind === 'date') {
      const valueFrom = sigil?.to ?? entry?.from ?? cursor
      result.date = {
        field: term.field,
        from: valueFrom,
        to: Math.max(valueFrom, entry?.to ?? cursor),
        range: !sigil,
        values: entry?.items.map(item => itemText(source, item)) ?? [],
        cursor,
      }
    }
    return result
  }

  const token = tokenAt(source, cursor)
  if (token?.name === 'String') {
    if (inString(source, token.from, cursor)) {
      result.kind = 'string'
      result.from = token.from
      result.to = token.to
      return result
    }
  }
  if (token?.name === 'ItemRef') {
    result.from = token.from
    result.to = token.to
    result.prefix = source.slice(token.from, cursor)
    const field = available.find(field => field.kind === 'id')
    if (field)
      result.pick = { field, from: token.from, to: token.to, search: result.prefix.slice(1) }
  }
  if (token?.name === 'Word') {
    result.from = token.from
    result.to = token.to
    result.prefix = source.slice(token.from, cursor)
    result.negated = token.parent?.parent?.name === 'Negation'
  }
  if (!result.prefix)
    result.previous = document.terms.find(
      term =>
        term.items.length &&
        !term.nested &&
        term.fields === available &&
        term.to < cursor &&
        /^\s+$/.test(source.slice(term.to, cursor))
    )
  const preceding = source.slice(scope?.from ?? 0, result.from)
  result.afterElement = /\S\s+$/.test(preceding) && !/(^|\s)(OR|-)\s*$|\(\s*$/.test(preceding)
  return result
}
