import type { SyntaxNode } from '@lezer/common'
import { children, syntaxError, syntaxTree, walk } from './syntax.ts'

export type WhitespaceEdit = { from: number; to: number; insert: string }

// One space between elements, none just inside parentheses. Gaps inside terms
// never contain whitespace (it would end the term), and literal text is untouched.
export function whitespaceEdits(source: string, cursor?: number): WhitespaceEdit[] {
  const tokens: SyntaxNode[] = []
  walk(syntaxTree(source).topNode, node => {
    if (!node.firstChild && node.to > node.from) tokens.push(node)
  })
  const edits: WhitespaceEdit[] = []
  const first = tokens[0]
  if (first && first.from > 0 && /^\s+$/.test(source.slice(0, first.from)))
    edits.push({ from: 0, to: first.from, insert: '' })
  for (let i = 1; i < tokens.length; i++) {
    const left = tokens[i - 1],
      right = tokens[i]
    const gap = source.slice(left.to, right.from)
    if (!gap || !/^\s+$/.test(gap)) continue
    let space = ' '
    if (['OpenParen', 'NestedOpen'].includes(left.name) || right.name === 'CloseParen') space = ''
    // Keep the space the caret is editing in.
    if (cursor !== undefined && cursor > left.to && cursor < right.from)
      space = gap.replace(/\n/g, ' ')
    if (gap !== space) edits.push({ from: left.to, to: right.from, insert: space })
  }
  const last = tokens.at(-1)
  if (last && cursor === undefined) {
    const tail = source.slice(last.to)
    if (/^\s+$/.test(tail) && tail !== ' ')
      edits.push({ from: last.to, to: source.length, insert: ' ' })
  }
  return edits
}

function topLevelElements(source: string) {
  const elements: SyntaxNode[] = []
  const or = syntaxTree(source).topNode.getChild('OrExpression')
  for (const child of or ? children(or) : [])
    if (child.name === 'AndExpression') elements.push(...children(child))
    else elements.push(child)
  return elements
}

// Explicit breaks only between top-level elements. Elements remain ordinary
// text and can still soft-wrap when wider than the editor.
export function lineBreakEdits(
  source: string,
  width: number,
  measure: (text: string) => number
): WhitespaceEdit[] {
  if (width <= 0) return []
  const edits: WhitespaceEdit[] = []
  let position = 0,
    column = 0
  function advance(text: string) {
    for (const token of text.match(/\n|[^\S\n]+|\S+/g) ?? []) {
      if (token === '\n') {
        column = 0
        continue
      }
      const size = measure(token)
      if (column && column + size > width) column = 0
      column += size
      if (column > width) column %= width
    }
  }
  for (const element of topLevelElements(source)) {
    advance(source.slice(position, element.from))
    const text = source.slice(element.from, element.to)
    const size = measure(text)
    const gap = /[ \t]+$/.exec(source.slice(0, element.from))
    if (gap && !text.includes('\n') && size <= width && column + size > width) {
      edits.push({ from: element.from - gap[0].length, to: element.from, insert: '\n' })
      column = 0
    }
    advance(text)
    position = element.to
  }
  return edits
}

// Words at one level form a single search phrase wherever they appear, so a
// valid query is rewritten to read that way: words first, then filters.
// Malformed input is left as typed.
export function hoistSearchText(source: string): string {
  const root = syntaxTree(source).topNode
  if (syntaxError(root, source)) return source
  const or = root.getChild('OrExpression')
  if (!or) return source
  let result = '',
    position = 0
  for (const and of or.getChildren('AndExpression')) {
    const elements = children(and)
    const words = elements.filter(element => element.name === 'Search')
    const others = elements.filter(element => element.name !== 'Search')
    const reordered = [...words, ...others]
    if (reordered.every((element, i) => element === elements[i])) continue
    result += source.slice(position, and.from)
    result += reordered.map(element => source.slice(element.from, element.to)).join(' ')
    position = and.to
  }
  return result + source.slice(position)
}

// The query without its search words (excluded ones too), keeping its filters:
// picking an item in the relationship select clears the search it was found
// by, so the filters still narrow the next pick. With OR at the top level,
// everything goes.
export function withoutSearchText(source: string): string {
  const or = syntaxTree(source).topNode.getChild('OrExpression')
  const ands = or?.getChildren('AndExpression') ?? []
  if (!or || ands.length !== 1 || or.getChild('Or')) return ''
  const isSearch = (node: SyntaxNode) =>
    node.name === 'Search' || (node.name === 'Negation' && node.getChild('Search') !== null)
  const kept = children(ands[0])
    .filter(element => !isSearch(element))
    .map(element => source.slice(element.from, element.to))
  return kept.length ? kept.join(' ') + ' ' : ''
}
