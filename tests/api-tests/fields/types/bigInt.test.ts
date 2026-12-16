import { describe, expect, test } from 'vitest'
import { list } from '@keystone-6/core'
import { allowAll } from '@keystone-6/core/access'
import { bigInt } from '@keystone-6/core/fields'
import { setupTestRunner } from '../../test-runner.ts'
import { dbProvider } from '../../utils.ts'
import { orderableFilterTests, filterTests, uniqueEqualityFilterTest } from './utils.ts'
import { mutation } from '../../run-field.ts'

for (const isNullable of [true, false]) {
  describe(`bigInt with isNullable: ${isNullable}`, () => {
    const values = [
      '-9223372036854775808',
      '-324523452345234',
      '0',
      '65536',
      '3452345324523145',
    ] as const
    filterTests(bigInt({ db: { isNullable } }), match => {
      orderableFilterTests(match, values, isNullable)
    })
    uniqueEqualityFilterTest(bigInt({ db: { isNullable }, isIndexed: 'unique' }), values)
  })
}

if (dbProvider === 'postgresql') {
  describe('bigInt with an autoincrement default', () => {
    const runner = setupTestRunner({
      config: {
        lists: {
          Test: list({
            access: allowAll,
            fields: {
              value: bigInt({ defaultValue: { kind: 'autoincrement' }, db: { isNullable: false } }),
            },
          }),
        },
      },
    })

    test(
      'assigns consecutive values when omitted on create',
      runner(async ({ context }) => {
        const { createTest } = mutation(context)
        await expect(createTest({ data: {}, query: 'value' })).resolves.toEqual({ value: '1' })
        await expect(createTest({ data: {}, query: 'value' })).resolves.toEqual({ value: '2' })
      })
    )

    test(
      'rejects explicit null on create and update',
      runner(async ({ context }) => {
        const { createTest, updateTest } = mutation(context)
        const data = { value: null }
        await expect(createTest({ data, query: 'id' })).rejects.toThrow('Test.value: missing value')
        const { id } = await createTest<{ id: string }>({ data: {}, query: 'id' })
        await expect(updateTest({ where: { id }, data, query: 'id' })).rejects.toThrow(
          'Test.value: missing value'
        )
      })
    )
  })
}

describe('bigInt validation bounds', () => {
  const runner = setupTestRunner({
    config: {
      lists: {
        Test: list({
          access: allowAll,
          fields: { value: bigInt({ validation: { min: 0n, max: 1000n } }) },
        }),
      },
    },
  })

  for (const operation of ['create', 'update'] as const) {
    for (const [value, error] of [
      ['0', undefined],
      ['1000', undefined],
      ['-1', 'value must be greater than or equal to 0'],
      ['1001', 'value must be less than or equal to 1000'],
    ] as const) {
      test(
        `${operation} ${error ? 'rejects' : 'accepts'} ${value}`,
        runner(async ({ context }) => {
          const result =
            operation === 'create'
              ? mutation(context).createTest({ data: { value }, query: 'value' })
              : mutation(context).updateTest({
                  where: {
                    id: (
                      await context.db.Test.createOne({
                        data: { value: '500' },
                        select: { id: true },
                      })
                    ).id.toString(),
                  },
                  data: { value },
                  query: 'value',
                })
          if (error) {
            await expect(result).rejects.toThrow(`Test.value: ${error}`)
          } else {
            await expect(result).resolves.toEqual({ value })
          }
        })
      )
    }
  }
})
