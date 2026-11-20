import type { SyntaxNode } from '@lezer/common'
import { children, syntaxTree, walk } from './syntax.ts'
import { documentContext } from './cursor.ts'
import type { ExpressionField } from './types.ts'
export { compileQuery } from './compiler.ts'
export { queryHighlights } from './syntax.ts'

export function queryReferences(source: string, fields: ExpressionField[]) {
  return documentContext(source, fields).references
}

// Only q is filter-bar state. Old search/filter/filterExpression parameters are ignored.
export function querySource(query: Record<string, unknown>, defaultQuery = '') {
  return typeof query.q === 'string' ? query.q : defaultQuery
}

// The elements (terms, groups, words, negations) a selection covers exactly,
// within one conjunction.
export function selectionTarget(source: string, from: number, to: number) {
  const selected = source.slice(from, to)
  const start = from + selected.length - selected.trimStart().length
  const end = to - (selected.length - selected.trimEnd().length)
  if (start >= end) return
  let target: SyntaxNode[] | undefined
  walk(syntaxTree(source).topNode, node => {
    if (target || node.to < start || node.from > end) return false
    if (node.name !== 'AndExpression') return
    const elements = children(node)
    const first = elements.findIndex(element => element.from === start)
    const last = elements.findIndex(element => element.to === end)
    if (first >= 0 && last >= first) target = elements.slice(first, last + 1)
  })
  return target && { from: start, to: end, elements: target }
}

// Alt+Shift+N negates the selection (or removes its `-`); Alt+Shift+G groups it.
export function selectionWrapEdit(source: string, from: number, to: number, negate: boolean) {
  const target = selectionTarget(source, from, to)
  if (!target) return
  const content = source.slice(target.from, target.to)
  const single = target.elements.length === 1 ? target.elements[0] : undefined
  let insert: string
  if (!negate) insert = `(${content})`
  else if (single?.name === 'Negation') insert = content.slice(1)
  else insert = single ? `-${content}` : `-(${content})`
  return { from: target.from, to: target.to, insert }
}

// The innermost element (a term, group, word, picker or negation of one) the
// caret is in or touching.
export function elementAt(source: string, cursor: number) {
  let found: SyntaxNode | undefined
  walk(syntaxTree(source).topNode, node => {
    if (node.to < cursor || node.from > cursor) return false
    if (node.name !== 'AndExpression') return
    for (const element of children(node))
      if (element.from <= cursor && cursor <= element.to) found = element
  })
  return found
}

// Alt+Shift+N with no selection: add or remove the `-` on the caret's element.
// The caret keeps its place in the text.
export function toggleNegationAt(source: string, cursor: number) {
  const element = elementAt(source, cursor)
  if (!element) return
  const negated = element.name === 'Negation'
  return {
    change: negated
      ? { from: element.from, to: element.from + 1, insert: '' }
      : { from: element.from, to: element.from, insert: '-' },
    anchor: negated ? Math.max(element.from, cursor - 1) : cursor + 1,
    negated,
  }
}
