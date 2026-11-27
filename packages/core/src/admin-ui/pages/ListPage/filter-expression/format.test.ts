import { expect, it } from 'vitest'
import { ChangeSet, Text } from '@codemirror/state'
import { hoistSearchText, lineBreakEdits, whitespaceEdits, withoutSearchText } from './format.ts'

function format(source: string, cursor?: number) {
  return ChangeSet.of(whitespaceEdits(source, cursor), source.length)
    .apply(Text.of([source]))
    .toString()
}

it('puts one space between elements and none inside parentheses', () => {
  expect(format('  jacket   status:draft\n( a:1  OR b:2 )  ')).toBe(
    'jacket status:draft (a:1 OR b:2) '
  )
  expect(format('tags:( name:x )')).toBe('tags:(name:x)')
  expect(format('label:"two  spaces"')).toBe('label:"two  spaces"')
})

it('keeps the space being typed in', () => {
  const source = 'status:draft   '
  expect(format(source, source.length)).toBe(source)
})

it('moves search words in front of the filters at each top-level conjunction', () => {
  expect(hoistSearchText('status:draft jacket count:1 repair')).toBe(
    'jacket repair status:draft count:1'
  )
  expect(hoistSearchText('jacket status:draft')).toBe('jacket status:draft')
  expect(hoistSearchText('a:1 x OR y b:2')).toBe('x a:1 OR y b:2')
  expect(hoistSearchText('a:1 x (')).toBe('a:1 x (')
})

it('breaks lines only between top-level elements', () => {
  const source = 'status:draft count:>=3 label:"a long value"'
  expect(lineBreakEdits(source, 25, text => text.length)).toEqual([
    { from: source.indexOf(' label'), to: source.indexOf('label'), insert: '\n' },
  ])
  expect(lineBreakEdits(source, 200, text => text.length)).toEqual([])
})

it('drops the search words and keeps the filters, for the next pick', () => {
  expect(withoutSearchText('verified:true jane')).toBe('verified:true ')
  expect(withoutSearchText('jane -cheap "a b" status:draft -done:true')).toBe(
    'status:draft -done:true '
  )
  expect(withoutSearchText('jane')).toBe('')
  expect(withoutSearchText('a:1 OR jane')).toBe('')
})
