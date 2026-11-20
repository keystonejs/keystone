import type { ExpressionField } from './types.ts'
import { documentContext, resolveCursor, type CursorContext } from './cursor.ts'
import { sigils } from './tokens.ts'
import { hashesFor, quote, stringParts } from './strings.ts'
import { finishPicking, idPicking } from './language.ts'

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
  // Space after picking items, with nothing typed, finishes the list.
  if (text === ' ' && from === to && source[from - 1] === ',') {
    const picking = idPicking(source, from, fields)
    const finish = picking && !picking.query ? finishPicking(source, picking) : undefined
    if (finish) return finish
  }
  const textValue = textValueInput(source, from, to, text, context)
  if (textValue !== undefined) return textValue || undefined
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

// Typing in a text field's value, outside its quotes. Text is quoted, and a
// text filter starts as `label:|""`, so:
// - a word that could still name one of the field's functions stays before the
//   quotes (`label:sta|""`), and `(` makes it that function: `starts_with("|")`;
// - a prefix (`=`) is typed as usual, and `"` steps into the quotes;
// - anything else goes into the quotes, with the word before it: `"sa|"`. In an
//   empty value, the first character starts the quotes.
// Returns null for typing as usual, undefined when the rule doesn't apply.
function textValueInput(
  source: string,
  from: number,
  to: number,
  text: string,
  context: CursorContext
): Edit | null | undefined {
  if (context.kind !== 'value' || context.field?.kind !== 'text') return
  if (from !== to || text.length !== 1 || /[\s,)]/.test(text)) return
  const item = context.item
  const word = item?.firstChild?.name === 'Bare' && item.to === from ? item : undefined
  const string = /^#*"/.test(source.slice(from)) ? stringParts(source, from) : undefined
  // In an empty value, before quotes, or at the end of a bare word.
  if (item && !word && !string) return
  const name = word ? source.slice(word.from, from) : ''
  const wordFrom = from - name.length
  const functions = context.entry?.sigil
    ? []
    : context.field.operators
        .filter(operator => operator.sigil.endsWith('('))
        .map(operator => operator.sigil.slice(0, -1))
  if (/\w/.test(text) && functions.some(fn => fn.startsWith(name + text))) return null
  if (text === '(' && functions.includes(name)) {
    const inner = string ? source.slice(from, string.to) : '""'
    return {
      from: wordFrom,
      to: string?.to ?? from,
      insert: `${name}(${inner})`,
      anchor: wordFrom + name.length + 1 + /^#*"/.exec(inner)![0].length,
    }
  }
  if (!name && !context.entry?.sigil && sigils.some(sigil => sigil.startsWith(text))) return null
  if (text === '(') return
  if (text === '"' && !name)
    return string ? { from, to, insert: '', anchor: string.contentFrom } : undefined
  // The word and the typed character go into the quotes, ahead of their text.
  const typed = name + (text === '"' ? '' : text)
  const content = typed + (string ? source.slice(string.contentFrom, string.contentTo) : '')
  const hashes = hashesFor(content)
  return {
    from: wordFrom,
    to: string?.to ?? from,
    insert: quote(content, hashes),
    anchor: wordFrom + hashes + 1 + typed.length,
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
