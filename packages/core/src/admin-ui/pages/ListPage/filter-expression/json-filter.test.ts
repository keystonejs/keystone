import { expect, it } from 'vitest'
import { compileQuery } from './compiler.ts'
import { fields } from './tests/fields.ts'
import { validInput, filterToExpression, type InputType } from './json-filter.ts'
const scalar = (name: string) => ({ kind: 'SCALAR', name })
const types = new Map<string, InputType>([
  [
    'TaskWhereInput',
    {
      kind: 'INPUT_OBJECT',
      name: 'TaskWhereInput',
      inputFields: [
        { name: 'label', type: { kind: 'INPUT_OBJECT', name: 'StringFilter' } },
        {
          name: 'AND',
          type: {
            kind: 'LIST',
            name: null,
            ofType: { kind: 'INPUT_OBJECT', name: 'TaskWhereInput' },
          },
        },
      ],
    },
  ],
  [
    'StringFilter',
    {
      kind: 'INPUT_OBJECT',
      name: 'StringFilter',
      inputFields: [
        { name: 'contains', type: scalar('String') },
        { name: 'in', type: { kind: 'LIST', name: null, ofType: scalar('String') } },
      ],
    },
  ],
])
it('validates filter JSON using its input type, rejecting unknown fields and wrong value types', () => {
  const type = { kind: 'INPUT_OBJECT', name: 'TaskWhereInput' }
  expect(validInput({ label: { contains: 'jacket' } }, type, types)).toBe(true)
  expect(validInput({ AND: [{ label: { in: ['one', 'two'] } }] }, type, types)).toBe(true)
  expect(validInput({ unknown: true }, type, types)).toBe(false)
  expect(validInput({ label: { contains: 123 } }, type, types)).toBe(false)
  expect(validInput([], type, types)).toBe(false)
})

const roundTrip = (where: Record<string, unknown>) => {
  const expression = filterToExpression(where, fields)
  if (expression !== undefined) expect(compileQuery(expression, fields)).toEqual(where)
  return expression
}

it('turns pasted JSON into terms with the same filters', () => {
  expect(roundTrip({ label: { contains: 'jacket' } })).toBe('label:jacket')
  expect(roundTrip({ label: { equals: 'jacket repair' } })).toBe('label:="jacket repair"')
  expect(roundTrip({ label: { equals: '' } })).toBe('label:=""')
  expect(roundTrip({ status: { in: ['draft', 'published'] } })).toBe('status:draft,published')
  expect(roundTrip({ count: { gte: 3 } })).toBe('count:>=3')
  expect(roundTrip({ count: { equals: null } })).toBe('count:null')
  expect(roundTrip({ author: { id: { equals: 'a1' } } })).toBe('author:(id:a1)')
  expect(roundTrip({ author: { id: { in: ['a1', 'a2'] } } })).toBe('author:(id:a1,a2)')
  expect(roundTrip({ id: { equals: 'p1' } })).toBe('id:p1')
  expect(roundTrip({ tags: { some: {} } })).toBe('tags:()')
  expect(filterToExpression({ tags: { none: {} } }, fields)).toBe('-tags:()')
})

it('preserves grouping, negation and related-item filters', () => {
  expect(roundTrip({ OR: [{ done: { equals: true } }, { count: { equals: 1 } }] })).toBe(
    'done:true OR count:1'
  )
  expect(
    roundTrip({
      AND: [
        { OR: [{ done: { equals: true } }, { count: { equals: 1 } }] },
        { label: { contains: 'x' } },
      ],
    })
  ).toBe('(done:true OR count:1) label:x')
  // NOT: [a, b] means neither, which is written as two negations.
  expect(
    filterToExpression({ NOT: [{ done: { equals: true } }, { count: { equals: 1 } }] }, fields)
  ).toBe('-done:true -count:1')
  expect(roundTrip({ tags: { some: { name: { contains: 'x' } } } })).toBe('tags:(name:x)')
  expect(filterToExpression({ tags: { every: { name: { contains: 'x' } } } }, fields)).toBe(
    '-tags:(-name:x)'
  )
  expect(filterToExpression({ tags: { none: { name: { contains: 'x' } } } }, fields)).toBe(
    '-tags:(name:x)'
  )
})

it('refuses filters it cannot represent rather than importing part of them', () => {
  expect(filterToExpression({ unknown: { equals: 1 } }, fields)).toBeUndefined()
  expect(filterToExpression({ label: { contains: 'x' }, unknown: true }, fields)).toBeUndefined()
})
