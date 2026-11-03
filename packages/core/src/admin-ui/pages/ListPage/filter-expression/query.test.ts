import { expect, it } from 'vitest'
import { selectionWrapEdit, toggleNegationAt } from './query.ts'

// | marks the caret; returns the source after toggling, with the new caret.
function toggle(marked: string) {
  const cursor = marked.indexOf('|')
  const source = marked.replace('|', '')
  const result = toggleNegationAt(source, cursor)
  if (!result) return undefined
  const { from, to, insert } = result.change
  const next = source.slice(0, from) + insert + source.slice(to)
  return next.slice(0, result.anchor) + '|' + next.slice(result.anchor)
}

it('excludes and includes the element at the caret', () => {
  expect(toggle('jacket status:dr|aft')).toBe('jacket -status:dr|aft')
  expect(toggle('jacket -status:dr|aft')).toBe('jacket status:dr|aft')
  expect(toggle('status:draft| jacket')).toBe('-status:draft| jacket')
  expect(toggle('jack|et')).toBe('-jack|et')
  expect(toggle('(a:1 OR b:|2)')).toBe('(a:1 OR -b:|2)')
  expect(toggle('tags:(name:sa|le)')).toBe('tags:(-name:sa|le)')
  expect(toggle('a:1 |')).toBe(undefined)
})

it('excludes or groups a selection of whole elements', () => {
  expect(selectionWrapEdit('a:1 b:2 c:3', 0, 7, true)).toEqual({
    from: 0,
    to: 7,
    insert: '-(a:1 b:2)',
  })
  expect(selectionWrapEdit('a:1 b:2', 0, 7, false)).toEqual({ from: 0, to: 7, insert: '(a:1 b:2)' })
  expect(selectionWrapEdit('-a:1', 0, 4, true)).toEqual({ from: 0, to: 4, insert: 'a:1' })
  expect(selectionWrapEdit('a:1 b:2', 0, 5, true)).toBeUndefined()
})
