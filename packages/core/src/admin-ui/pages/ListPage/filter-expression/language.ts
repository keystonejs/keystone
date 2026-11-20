import type { SyntaxNode } from '@lezer/common'
import { documentContext, itemText, type CursorContext, type TermInfo } from './cursor.ts'
import { sigils } from './tokens.ts'
import { quote, stringParts } from './strings.ts'
import type { ExpressionField } from './types.ts'
export type { ExpressionField } from './types.ts'

export type Suggestion = {
  label: string
  detail: string
  from: number
  to: number
  text: string
  // Caret offset within `text`; defaults to its end.
  caret?: number
  // Open completion again after applying (the next step of a term).
  next?: boolean
  // Ends a value: add a separating space after it.
  finish?: boolean
  field?: ExpressionField
  // Shown and applied while Shift is held.
  negative?: { label: string; text: string }
  // Closes the completions without editing, like Escape.
  dismiss?: boolean
  // A select option that toggles in or out of the value list: whether it's in.
  checked?: boolean
}

// Values are written bare when that round-trips, and quoted otherwise.
export function formatValue(value: string) {
  return /^[^\s(),"]+$/.test(value) &&
    !sigils.some(sigil => value.startsWith(sigil)) &&
    !value.includes('..') &&
    value !== 'null'
    ? value
    : quote(value)
}

function rank(field: ExpressionField, prefix: string) {
  const query = prefix.toLowerCase()
  if (!query) return 1
  const path = field.path.toLowerCase(),
    label = field.label.toLowerCase()
  if (path.startsWith(query) || label.startsWith(query)) return 2
  if (label.split(/\s+/).some(word => word.startsWith(query))) return 1.5
  if (path.includes(query) || label.includes(query)) return 1
  return 0
}

// An item of the list is `id:a1`, labelled ID (the id field's own label is the
// list's singular, for its pills: "Unknown author").
const asShown = (field: ExpressionField) =>
  field.kind === 'id' ? { ...field, label: 'ID' } : field

export function fieldSuggestions(context: CursorContext): Suggestion[] {
  const fields = context.fields
    .filter(field => field.kind !== 'search')
    .map(field => ({ field, rank: rank(asShown(field), context.prefix) }))
    .filter(entry => entry.rank > 0)
    .sort((a, b) => b.rank - a.rank)
    .slice(0, 12)
  return fields.map(({ field }) => {
    // Relationships go straight to a filter of the related items, caret inside:
    // left empty, it matches any related item.
    const related = !!field.fields && !!field.resolveNested
    const text = related ? `${field.path}:()` : `${field.path}:`
    const label = asShown(field).label
    return {
      label,
      detail: text,
      from: context.from,
      to: context.to,
      text: context.kind === 'key' ? field.path : text,
      caret: context.kind === 'key' ? field.path.length + 1 : related ? text.length - 1 : undefined,
      next: true,
      field,
      negative:
        context.negated || context.kind === 'key'
          ? undefined
          : { label: `Not ${label === 'ID' ? label : label.toLowerCase()}`, text: `-${text}` },
    }
  })
}

// Whether the current prefix begins a field name, so Enter should choose it.
export function prefixMatchesField(context: CursorContext) {
  return (
    !!context.prefix &&
    context.fields.some(
      field => field.kind !== 'search' && rank(asShown(field), context.prefix) === 2
    )
  )
}

export function suggestionsForContext(context: CursorContext): Suggestion[] {
  if (context.kind === 'string') return []
  if (context.kind === 'element' || context.kind === 'key') {
    // Inside `key:(…)`: everything as at the top level (ID picks items).
    const options = fieldSuggestions(context)
    // Right after a value: another value for the same field. A comma means "or";
    // for to-many relationships, a second term means "and" (has both).
    const previous = context.kind === 'element' ? context.previous : undefined
    if (previous?.field) {
      const path = previous.field.path
      options.unshift({
        label: 'Or another value',
        detail: ',',
        from: previous.to,
        to: context.cursor,
        text: ',',
        next: true,
      })
      if (previous.field.kind === 'many')
        options.splice(1, 0, {
          label: 'And another value',
          detail: `${path}:`,
          from: context.cursor,
          to: context.cursor,
          text: `${path}:`,
          next: true,
        })
    }
    if (context.kind === 'element' && context.afterElement && 'OR'.startsWith(context.prefix))
      options.push({
        label: 'Match either',
        detail: 'OR',
        from: context.from,
        to: context.to,
        text: 'OR ',
      })
    return options
  }
  return valueSuggestions(context)
}

// As a relationship's value, picking specific items starts an `id:` value (see
// idPicking) inside a nested filter: `author:(id:|)`.
function pickOption(at: number): Suggestion {
  return {
    label: 'Pick a specific item…',
    detail: '(id:)',
    from: at,
    to: at,
    text: '(id:)',
    caret: 4,
    next: true,
  }
}

function valueSuggestions(context: CursorContext): Suggestion[] {
  const term = context.term!
  const field = context.field
  if (!field || term.nested) return []
  const options: Suggestion[] = []
  // Each comma-separated entry has its own prefix, so these are per entry.
  const entry = context.entry
  const atStart = !entry
  // The caret is at the start of a value that has no prefix.
  const beforeValue = !!entry && !entry.sigil && context.cursor === entry.from
  const editingSigil = !!entry?.sigil && context.cursor < entry.sigil.to
  // The whole value is still empty: term-level choices (pick, nested) apply.
  const termEmpty = !term.entries.length
  // null is a whole entry: no prefix, not a range.
  const single = !entry?.sigil && !entry?.range
  // A value that is already complete (`verified:true|`) lists every option, to
  // swap it; otherwise the typed text narrows them.
  const current = context.item ? itemText(context.source, context.item).toLowerCase() : ''
  const complete =
    !!current &&
    ((field.kind === 'boolean' && (current === 'true' || current === 'false')) ||
      (field.kind === 'select' &&
        !!field.options?.some(
          option => option.value.toLowerCase() === current || option.label.toLowerCase() === current
        )))
  const query = complete ? '' : context.prefix.replace(/^"/, '').toLowerCase()
  // A word typed before a text value's quotes (`label:sta|""`) is a function
  // being named, until it can't be one (see editing.ts).
  const naming =
    field.kind === 'text' &&
    !entry?.sigil &&
    context.item?.firstChild?.name === 'Bare' &&
    context.cursor === context.item.to
  if (naming) {
    const word = context.source.slice(context.item!.from, context.cursor).toLowerCase()
    const string = stringParts(context.source, context.cursor)
    const inner = string ? context.source.slice(context.cursor, string.to) : '""'
    return field.operators
      .filter(operator => operator.sigil.endsWith('(') && operator.sigil.startsWith(word))
      .map(operator => ({
        label: operator.label,
        detail: `${operator.sigil})`,
        from: context.item!.from,
        to: string?.to ?? context.cursor,
        text: `${operator.sigil}${inner})`,
        caret: operator.sigil.length + (/^#*"/.exec(inner)?.[0].length ?? 0),
      }))
  }
  const value = (label: string, text: string, detail = '') => {
    if (query && !label.toLowerCase().includes(query) && !text.toLowerCase().includes(query)) return
    options.push({
      label,
      detail,
      from: context.from,
      to: context.to,
      text,
      finish: true,
    })
  }
  if (!editingSigil) {
    if (field.kind === 'boolean') {
      value('true', 'true')
      value('false', 'false')
    }
    if (field.kind === 'select') {
      for (const option of field.options ?? []) {
        const label = option.label
        if (
          query &&
          !label.toLowerCase().includes(query) &&
          !option.value.toLowerCase().includes(query)
        )
          continue
        options.push(selectToggle(context, complete, label, option.value, [option.value, label]))
      }
      if (field.resolveNull && single && (!query || 'is empty null'.includes(query)))
        options.push(selectToggle(context, complete, 'Is empty', 'null', ['null']))
    }
  }
  // Fields without values to list (text, numbers) start with their default
  // operator, which has no prefix: choosing it, or Escape, leaves the caret to
  // type the value (for text, inside the quotes it starts). On an existing
  // prefix, it removes the prefix. Before a value without a prefix
  // (`label:|"jacket"`), the prefixes can be added.
  const fallback = field.operators.find(op => !op.sigil && op.operand === 'value')
  const enumerable = ['boolean', 'select', 'date'].includes(field.kind) || !!field.relationship
  // The entry rewritten with an operator: in an empty slot, before a value or
  // in place of the prefix being edited. A function's `)` comes and goes with
  // it, and a function on text starts with quotes. Before quoted text, the
  // caret moves on into it.
  const withOperator = (sigil: string) => {
    const call = sigil.endsWith('(')
    let inner = entry
      ? context.source.slice(entry.sigil?.to ?? entry.from, entry.close?.from ?? entry.to)
      : ''
    // Text is quoted: choosing an operator for it starts the quotes.
    if (!inner && field.kind === 'text') inner = '""'
    const opening = /^#*"/.exec(inner)?.[0] ?? ''
    return {
      from: entry?.from ?? context.cursor,
      to: entry?.to ?? context.cursor,
      text: sigil + inner + (call ? ')' : ''),
      caret: sigil.length + opening.length,
      next: !opening,
    }
  }
  if (fallback && !enumerable && (atStart || beforeValue || editingSigil))
    options.push(
      editingSigil || field.kind === 'text'
        ? { label: fallback.label, detail: '', ...withOperator('') }
        : {
            label: fallback.label,
            detail: 'esc',
            from: context.cursor,
            to: context.cursor,
            text: '',
            dismiss: true,
          }
    )
  if (!editingSigil && enumerable && field.kind !== 'select' && field.resolveNull && single)
    value('Is empty', 'null', 'null')
  if ((atStart || beforeValue || editingSigil) && field.kind !== 'date') {
    const seen = new Set<string>()
    for (const operator of field.operators) {
      if (!operator.sigil || seen.has(operator.sigil)) continue
      seen.add(operator.sigil)
      options.push({
        label: operator.label,
        detail: operator.sigil.endsWith('(') ? `${operator.sigil})` : operator.sigil,
        ...withOperator(operator.sigil),
      })
    }
  }
  if (!editingSigil && !enumerable && field.resolveNull && single) value('Is empty', 'null', 'null')
  if (atStart && field.relationship && field.kind !== 'id')
    options.unshift(pickOption(context.cursor))
  // Related items matching a filter, with the caret inside it. Left empty, the
  // filter matches any item: `tags:()` has any tags and `-tags:()` has none.
  if (termEmpty && field.fields && field.resolveNested) {
    const label = field.label.toLowerCase()
    if (field.kind === 'many') {
      const negation = term.node.parent?.name === 'Negation' ? term.node.parent : undefined
      const any = negation
        ? { from: negation.from, text: `${field.path}:()` }
        : { from: context.cursor, text: '()' }
      const none = negation
        ? { from: context.cursor, text: '()' }
        : { from: term.from, text: `-${field.path}:()` }
      for (const [name, detail, edit] of [
        [`Any ${label} matching…`, `${field.path}:()`, any],
        [`No ${label} matching…`, `-${field.path}:()`, none],
      ] as const)
        options.push({
          label: name,
          detail,
          from: edit.from,
          to: context.cursor,
          text: edit.text,
          caret: edit.text.length - 1,
          next: true,
        })
    } else
      options.push({
        label: `The ${label} matching…`,
        detail: '()',
        from: context.cursor,
        to: context.cursor,
        text: '()',
        caret: 1,
        next: true,
      })
  }
  return options
}

// The edit for a suggestion: replace its range and place the caret.
// Select values are a set to tick: an option toggles in or out of the comma
// list, replacing any partly typed entry, and the menu stays open. Space ends
// the filter as usual.
function selectToggle(
  context: CursorContext,
  complete: boolean,
  label: string,
  value: string,
  matches: string[]
): Suggestion {
  const term = context.term!
  const source = context.source
  // The entry at the caret is typed text to replace, unless it's already a value.
  const typed = context.item && !complete ? context.item : undefined
  const items = term.items.filter(item => item !== typed)
  const isThis = (item: (typeof items)[number]) => {
    const raw = source.slice(item.from, item.to)
    const text = raw === 'null' ? 'null' : itemText(source, item)
    return matches.some(match => match.toLowerCase() === text.toLowerCase())
  }
  const checked = items.some(isThis)
  const entries = items.map(item => source.slice(item.from, item.to))
  const insert = value === 'null' ? 'null' : formatValue(value)
  if (checked) entries.splice(0, entries.length, ...entries.filter((_, i) => !isThis(items[i])))
  else
    entries.splice(
      typed ? items.filter(item => item.from < typed.from).length : entries.length,
      0,
      insert
    )
  const from = term.colon?.to ?? term.key.to
  return {
    label,
    detail: value,
    from,
    to: Math.max(from, term.value?.to ?? from, context.cursor),
    text: entries.join(','),
    checked,
    next: true,
  }
}

export function completionEdit(source: string, option: Suggestion, negative = false) {
  const useNegative = negative && !!option.negative
  let insert = useNegative ? option.negative!.text : option.text
  // The negative form only adds a prefix, so the caret keeps its place after it.
  const shift = insert.length - option.text.length
  let caret = option.caret === undefined ? insert.length : option.caret + (useNegative ? shift : 0)
  const to = option.to
  if (option.finish) {
    // A finished value is followed by exactly one space, ready for the next filter.
    if (source[to] === ' ') caret = insert.length + 1
    else {
      insert += ' '
      caret = insert.length
    }
  } else if (option.text === 'OR ' && source[to] === ' ') insert = 'OR'
  return { from: option.from, to, insert, anchor: option.from + caret }
}

// A space after the last element puts the caret ready for the next filter. It is
// not added where a space would end something unfinished (`key:`, `a,`, `-`, …).
function endsInOpenString(source: string) {
  for (let i = 0; i < source.length; i++) {
    if (source[i] !== '"' && source[i] !== '#') continue
    const parts = stringParts(source, i)
    if (!parts) continue
    if (!parts.closed) return true
    i = parts.to - 1
  }
  return false
}

export function withTrailingSpace(source: string) {
  if (!source || /\s$/.test(source) || /(:|,|\.\.|-|\(|[>=<^$])$/.test(source)) return source
  return endsInOpenString(source) ? source : source + ' '
}

// Picking items is typing in an `id:` value: the entry at the caret is a
// search of the list, whose results are narrowed by the filters around the
// term (the rest of `author:(…)`, or of the query), as in the relationship
// select. Results are a set to tick, like select values: Enter toggles one in or
// out of the list, which then ends in `,` ready for the next search:
// `author:(verified:true id:ja|)` → `author:(verified:true id:a1,|)`.
export type IdPicking = {
  // The id field: its relationship is the list searched.
  field: ExpressionField
  term: TermInfo
  // The entry being typed, the search.
  query: string
  // The items already picked.
  picked: SyntaxNode[]
  // What the results match: the filters around the term, and the query.
  search: string
}

export function idPicking(
  source: string,
  cursor: number,
  fields: ExpressionField[]
): IdPicking | undefined {
  const document = documentContext(source, fields)
  const term = document.terms
    .filter(
      term =>
        term.field?.kind === 'id' &&
        !term.nested &&
        !!term.colon &&
        term.colon.to <= cursor &&
        cursor <= term.to
    )
    .sort((a, b) => a.to - a.from - (b.to - b.from))[0]
  if (!term) return
  const entry = term.entries.find(entry => entry.from <= cursor && cursor <= entry.to)
  if (entry?.sigil || entry?.range) return
  const item = entry?.items[0]
  const query = item ? itemText(source, item) : ''
  const scope = document.scopes
    .filter(scope => scope.from <= term.from && term.to <= scope.to)
    .sort((a, b) => a.to - a.from - (b.to - b.from))[0]
  const from = term.node.parent?.name === 'Negation' ? term.node.parent.from : term.from
  const around = (
    source.slice(scope?.from ?? 0, from) +
    ' ' +
    source.slice(term.to, scope?.to ?? source.length)
  ).trim()
  return {
    field: term.field!,
    term,
    query,
    picked: term.items.filter(other => other !== item),
    search: `${around} ${query}`.trim(),
  }
}

// Toggles an item in or out of the list, replacing the search typed for it.
export function pickToggle(source: string, picking: IdPicking, id: string) {
  const { term, picked } = picking
  const entries = picked.map(item => source.slice(item.from, item.to))
  const index = picked.findIndex(item => itemText(source, item) === id)
  if (index >= 0) entries.splice(index, 1)
  else entries.push(formatValue(id))
  const text = entries.length ? entries.join(',') + ',' : ''
  return {
    from: term.colon!.to,
    to: term.value?.to ?? term.colon!.to,
    text,
    caret: text.length,
    checked: index >= 0,
  }
}

// Finishing (Escape, or space with nothing typed): the trailing `,` and any
// search go, and the caret moves on past the term (and the relationship filter
// it is in), ready for the next filter: `author:(id:a1,|)` → `author:(id:a1) |`.
export function finishPicking(source: string, picking: IdPicking) {
  const { term, picked } = picking
  if (!picked.length) return
  const from = picked[picked.length - 1].to
  const rest = source.slice(term.to)
  const closing = /^\)*/.exec(rest)![0]
  const space = rest.slice(closing.length).startsWith(' ') ? '' : ' '
  return {
    from,
    to: term.to + closing.length,
    insert: closing + space,
    anchor: from + closing.length + 1,
  }
}
