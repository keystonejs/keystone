import { describe, expect, test } from 'vitest'
import { config, list } from '@keystone-6/core'
import { createSystem } from '@keystone-6/core/___internal-do-not-use-will-break-in-patch/artifacts'
import { allowAll } from '@keystone-6/core/access'
import { select } from '@keystone-6/core/fields'
import { dbProvider } from '../../utils.ts'
import { orderableFilterTests, filterTests, uniqueEqualityFilterTest } from './utils.ts'

describe('select option values', () => {
  function getSystem(
    type: 'enum' | 'string',
    options: (string | { label: string; value: string })[]
  ) {
    return createSystem(
      config({
        db: { prismaClientOptions: () => ({}), provider: 'sqlite' },
        lists: {
          Post: list({ access: allowAll, fields: { external: select({ type, options }) } }),
        },
      })
    )
  }

  test('accepts GraphQL enum values with punctuation in their labels', () => {
    expect(() => getSystem('enum', [{ label: '-', value: 'none' }, 'dev_to'])).not.toThrow()
  })

  test('accepts punctuation in string option values', () => {
    expect(() => getSystem('string', [{ label: '-', value: '-' }, 'dev.to'])).not.toThrow()
  })

  test('identifies the field and invalid value in an enum option object', () => {
    expect(() => getSystem('enum', [{ label: '-', value: '-' }])).toThrow(
      'Post.external: invalid GraphQL enum option value "-"'
    )
  })

  test.each(['', '1number', 'with spaces', 'true', 'false', 'null', '__reserved'])(
    'identifies the field and invalid shorthand enum value %j',
    value => {
      expect(() => getSystem('enum', [value])).toThrow(
        `Post.external: invalid GraphQL enum option value ${JSON.stringify(value)}`
      )
    }
  )
})

for (const isNullable of [true, false]) {
  describe(`select with isNullable: ${isNullable}`, () => {
    for (const [type, options] of [
      [
        'string',
        [
          '1number',
          'a string',
          'b @¯\\_(ツ)_/¯',
          'c another string',
          'd blah',
          'e something else',
          'f blah blah',
        ].map(value => ({ value, label: value })),
        ['integer', Array.from({ length: 6 }).map((_, i) => ({ value: i, label: i.toString() }))],
        ...(dbProvider === 'postgresql'
          ? [
              [
                'enum',
                Array.from({ length: 6 }).map((_, i) => ({
                  value: 'a' + i.toString(),
                  label: i.toString(),
                })),
              ],
            ]
          : []),
      ],
    ] as const) {
      describe(`type: ${type}`, () => {
        const values = [
          options[0].value,
          options[2].value,
          options[3].value,
          options[4].value,
          options[5].value,
        ] as const
        filterTests(select({ db: { isNullable }, options, type }), match => {
          orderableFilterTests(match, values, isNullable)
        })
        uniqueEqualityFilterTest(
          select({ db: { isNullable }, options, type, isIndexed: 'unique' }),
          values
        )
      })
    }
  })
}
