import type { ExpressionField } from './types.ts'
import { documentContext, resolveCursor } from './cursor.ts'
import { sigils } from './tokens.ts'
import { hashesFor, quote, stringParts } from './strings.ts'

type Edit = { from: number; to: number; insert: string; anchor: number }

// Typing helpers: pairs quotes and parentheses, adds `#`s to text that needs
// them, and joins a comma onto the value before it (`status:draft |` + `,` →
// `status:draft,|`).
export function smartInput(
  source: string,
  from: number,
  to: number,
  text: string,
  fields: ExpressionField[] = []
): Edit | undefined {
  const context = resolveCursor(source, from, fields)
  if (context.kind === 'string') return stringInput(source, context.from, from, to, text)
  // Text values are always quoted: the first character of one starts the
  // quotes, unless it starts a prefix (`label:^`).
  if (
    context.kind === 'value' &&
    context.field?.kind === 'text' &&
    !context.item &&
    from === to &&
    text.length === 1 &&
    !/[\s"(),]/.test(text) &&
    (context.entry?.sigil || !sigils.some(sigil => sigil.startsWith(text)))
  ) {
    return { from, to, insert: quote(text), anchor: from + 2 }
  }
  const selected = source.slice(from, to)
  if (text === '"') {
    // Quotes the selection, with the caret before the closing quote.
    const hashes = hashesFor(selected)
    return { from, to, insert: quote(selected), anchor: from + hashes + 1 + selected.length }
  }
  if (text === '(') return { from, to, insert: `(${selected})`, anchor: from + 1 }
  if (text === ')' && from === to && source[from] === ')')
    return { from, to: from + 1, insert: ')', anchor: from + 1 }
  if (text === ',' && from === to && source[from - 1] === ' ') {
    const term = documentContext(source, fields).terms.find(term => term.to === from - 1)
    if (term?.items.length && !term.nested)
      return { from: from - 1, to: from, insert: ',', anchor: from }
  }
}

// Text typed or pasted over `from`..`to`, within the string starting at
// `start`. A `"` before the closing delimiter steps over it, and one in an
// unclosed string closes it. Text that would end the string early, such as a
// `"` (or `"#` in `#"…"#`), adds `#`s to both ends instead: `"a|b"` + `"` →
// `#"a"|b"#`. Text never needs escaping.
export function stringInput(
  source: string,
  start: number,
  from: number,
  to: number,
  text: string
): Edit | undefined {
  const parts = stringParts(source, start)
  if (!parts || from < parts.contentFrom || (parts.closed && to > parts.contentTo)) return
  const closing = '"' + '#'.repeat(parts.hashes)
  if (!parts.closed)
    return text === '"' && from === to
      ? { from, to, insert: closing, anchor: from + closing.length }
      : undefined
  if (text === '"' && from === to && from === parts.contentTo)
    return { from, to: parts.to, insert: closing, anchor: parts.to }
  const content = source.slice(parts.contentFrom, from) + text + source.slice(to, parts.contentTo)
  const hashes = hashesFor(content)
  if (hashes <= parts.hashes) return
  return {
    from: start,
    to: parts.to,
    insert: quote(content, hashes),
    anchor: start + hashes + 1 + (from - parts.contentFrom) + text.length,
  }
}

export function pairBackspace(source: string, position: number): Edit | undefined {
  const pair = source.slice(position - 1, position + 1)
  if (pair !== '()' && pair !== '""') return
  // An empty `#"|"#` goes with its `#`s.
  let hashes = 0
  if (pair === '""')
    while (source[position - 2 - hashes] === '#' && source[position + 1 + hashes] === '#') hashes++
  return {
    from: position - 1 - hashes,
    to: position + 1 + hashes,
    insert: '',
    anchor: position - 1 - hashes,
  }
}

// Pasting over a selection inside quoted text adds the `#`s the text needs.
export function pasteIntoString(
  source: string,
  from: number,
  to: number,
  text: string,
  fields: ExpressionField[] = []
): Edit | undefined {
  const context = resolveCursor(source, from, fields)
  if (context.kind !== 'string' || text.includes('\n')) return
  return stringInput(source, context.from, from, to, text)
}

// Filter JSON can be pasted anywhere except inside quoted text.
export function canPasteFilter(source: string, from: number, fields: ExpressionField[] = []) {
  return resolveCursor(source, from, fields).kind !== 'string'
}
