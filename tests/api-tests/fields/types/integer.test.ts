import { describe, expect, test } from 'vitest'
import { list } from '@keystone-6/core'
import { allowAll } from '@keystone-6/core/access'
import { integer } from '@keystone-6/core/fields'
import { mutation } from '../../run-field.ts'
import { setupTestRunner } from '../../test-runner.ts'
import { orderableFilterTests, filterTests, uniqueEqualityFilterTest } from './utils.ts'

for (const isNullable of [true, false]) {
  describe(`integer with isNullable: ${isNullable}`, () => {
    const values = [-234, 0, 5, 43, 65345] as const
    filterTests(integer({ db: { isNullable } }), match => {
      orderableFilterTests(match, values, isNullable)
    })
    uniqueEqualityFilterTest(integer({ db: { isNullable }, isIndexed: 'unique' }), values)
  })
}

describe('required integer with a default', () => {
  const runner = setupTestRunner({
    config: {
      lists: {
        Test: list({
          access: allowAll,
          fields: {
            value: integer({
              defaultValue: 5,
              validation: { isRequired: true },
              db: { isNullable: true },
            }),
          },
        }),
      },
    },
  })

  test(
    'uses the default when omitted but rejects explicit null on create and update',
    runner(async ({ context }) => {
      const { createTest, updateTest } = mutation(context)
      const item = await createTest<{ id: string; value: number }>({ data: {}, query: 'id value' })
      expect(item.value).toBe(5)
      const data = { value: null }
      await expect(createTest({ data, query: 'id' })).rejects.toThrow('Test.value: missing value')
      await expect(updateTest({ where: { id: item.id }, data, query: 'id' })).rejects.toThrow(
        'Test.value: missing value'
      )
    })
  )
})
