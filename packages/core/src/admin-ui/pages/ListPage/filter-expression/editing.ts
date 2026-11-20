import type { ExpressionField } from './types.ts'
import { documentContext, resolveCursor } from './cursor.ts'
import { sigils } from './tokens.ts'

type Edit = { from: number; to: number; insert: string; anchor: number }

// Typing helpers: pairs quotes and parentheses, escapes inside text, and joins
// a comma onto the value before it (`status:draft |` + `,` → `status:draft,|`).
export function smartInput(
  source: string,
  from: number,
  to: number,
  text: string,
  fields: ExpressionField[] = []
): Edit | undefined {
  const context = resolveCursor(source, from, fields)
  if (context.kind === 'string') {
    if (text === '"' && from === to && source[from] === '"' && source[from - 1] !== '\\')
      return { from, to: from + 1, insert: '"', anchor: from + 1 }
    const insert = JSON.stringify(text).slice(1, -1)
    return insert === text ? undefined : { from, to, insert, anchor: from + insert.length }
  }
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
    const insert = JSON.stringify(text)
    return { from, to, insert, anchor: from + insert.length - 1 }
  }
  const selected = source.slice(from, to)
  if (text === '"') {
    const insert = JSON.stringify(selected)
    return { from, to, insert, anchor: from + 1 + (insert.length - 2) * +(from !== to) }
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

export function pairBackspace(source: string, position: number): Edit | undefined {
  const pair = source.slice(position - 1, position + 1)
  if (pair !== '()' && pair !== '""') return
  return { from: position - 1, to: position + 1, insert: '', anchor: position - 1 }
}

// Filter JSON can be pasted anywhere except inside quoted text.
export function canPasteFilter(source: string, from: number, fields: ExpressionField[] = []) {
  return resolveCursor(source, from, fields).kind !== 'string'
}
