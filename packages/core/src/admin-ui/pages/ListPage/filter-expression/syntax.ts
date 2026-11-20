import { LRLanguage } from '@codemirror/language'
import type { Tree, SyntaxNode } from '@lezer/common'
import { parser } from './parser.ts'
import { ExpressionError, type ExpressionField, type HighlightToken } from './types.ts'

export const filterLanguage = LRLanguage.define({ parser, languageData: {} })
const cache = new Map<string, Tree>()
export function rememberSyntax(source: string, tree: Tree) {
  cache.set(source, tree)
  if (cache.size > 32) cache.delete(cache.keys().next().value!)
}
export function syntaxTree(source: string): Tree {
  let tree = cache.get(source)
  if (!tree) {
    tree = parser.parse(source)
    rememberSyntax(source, tree)
  }
  return tree
}
export function children(node: SyntaxNode): SyntaxNode[] {
  const result: SyntaxNode[] = []
  for (let child = node.firstChild; child; child = child.nextSibling) result.push(child)
  return result
}
export function walk(node: SyntaxNode, visit: (node: SyntaxNode) => void | false) {
  if (visit(node) === false) return
  for (const child of children(node)) walk(child, visit)
}
export function text(source: string, node: SyntaxNode) {
  return source.slice(node.from, node.to)
}

export function syntaxError(node: SyntaxNode, source?: string): ExpressionError | undefined {
  let error: ExpressionError | undefined
  walk(node, node => {
    if (error) return false
    if (node.type.isError) error = recoveredError(node, source)
  })
  return error
}
function recoveredError(node: SyntaxNode, source?: string) {
  const parent = node.parent
  if (parent?.name === 'Group' || parent?.name === 'NestedQuery')
    return new ExpressionError('Close this group with ).', parent.from, parent.to)
  const at = source?.slice(node.from, node.to + 1) ?? ''
  if (at.startsWith(')'))
    return new ExpressionError('Remove this ), it has no matching (.', node.from, node.from + 1)
  return new ExpressionError('Finish this filter.', node.from, node.to)
}

// Resolve metadata on the concrete nodes without compiling or requiring valid input.
export function queryHighlights(source: string, fields: ExpressionField[]): HighlightToken[] {
  const result: HighlightToken[] = []
  const push = (node: SyntaxNode, role: HighlightToken['role'], field?: ExpressionField) =>
    result.push({ text: text(source, node), start: node.from, end: node.to, role, field })
  function visit(node: SyntaxNode, available: ExpressionField[]) {
    switch (node.name) {
      case 'Term': {
        const key = node.getChild('Key')
        const field = key ? available.find(field => field.path === text(source, key)) : undefined
        for (const child of children(node)) {
          if (child.name === 'Key') push(child, 'field', field)
          else if (child.name === 'Colon') push(child, 'punctuation')
          else visit(child, field?.fields ?? [])
        }
        return
      }
      case 'Sigil':
        return push(node, 'operator')
      // A function's name and parentheses are its operator: `starts_with(…)`.
      case 'Call':
        for (const child of children(node)) {
          if (child.name === 'CallOpen' || child.name === 'CloseParen') push(child, 'operator')
          else visit(child, available)
        }
        return
      case 'Bare':
      case 'ValueString':
        return push(node, 'value')
      case 'ValueComma':
      case 'RangeDots':
      case 'OpenParen':
      case 'CloseParen':
      case 'NestedOpen':
        return push(node, 'punctuation')
      case 'Or':
      case 'Minus':
        return push(node, 'keyword')
      case 'PickOpen':
      case 'ValuePickOpen':
        // `#` is the keyword; its `(` is punctuation, like the `)` that closes it.
        result.push(
          { text: '#', start: node.from, end: node.from + 1, role: 'keyword' },
          { text: '(', start: node.from + 1, end: node.to, role: 'punctuation' }
        )
        return
      case 'Word':
      case 'String':
        return push(node, 'search')
    }
    for (const child of children(node)) visit(child, available)
  }
  visit(syntaxTree(source).topNode, fields)
  return result
}
