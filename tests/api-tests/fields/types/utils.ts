import { describe, expect, test } from 'vitest'
import { list } from '@keystone-6/core'
import { integer } from '@keystone-6/core/fields'
import { setupTestRunner } from '@keystone-6/api-tests/test-runner'
import type { FieldTypeFunc, BaseListTypeInfo } from '@keystone-6/core/types'
import { allowAll } from '@keystone-6/core/access'
import { query } from '../../run-field.ts'

function filterTestRunner(field: FieldTypeFunc<BaseListTypeInfo>) {
  return setupTestRunner({
    config: {
      lists: {
        Test: list({
          access: allowAll,
          fields: {
            index: integer(),
            testField: field,
          },
        }),
      },
    },
  })
}

// this isn't for any proper checking, invalid things will throw at runtime anyway
// it's just a bit of autocomplete convenience
type VagueFieldFilter = {
  equals?: unknown
  in?: unknown[] | null
  notIn?: unknown[] | null
  lt?: unknown
  lte?: unknown
  gt?: unknown
  gte?: unknown
  contains?: string
  startsWith?: string
  endsWith?: string
  mode?: 'default' | 'insensitive'
  isSet?: boolean
  not?: VagueFieldFilter
}

type Match = (
  inputValues: readonly unknown[],
  where: VagueFieldFilter | undefined,
  expected: readonly number[] | string
) => void

export function filterTests(field: FieldTypeFunc<BaseListTypeInfo>, cb: (match: Match) => void) {
  const runner = filterTestRunner(field)
  for (const kind of ['without negation', 'with negation'] as const) {
    describe(kind, () => {
      const match: Match = (inputValues, where, expected) =>
        test(
          JSON.stringify(where),
          runner(async ({ context }) => {
            for (const [idx, data] of inputValues.entries()) {
              await context.db.Test.createOne({ data: { index: idx, testField: data } })
            }
            const items = query(context).tests<{ index: number }[]>({
              where:
                kind === 'with negation' ? { NOT: { testField: where } } : { testField: where },
              orderBy: { index: 'asc' },
              query: 'index',
            })
            if (typeof expected === 'string') {
              await expect(items).rejects.toThrow(expected)
              return
            }

            let expectedIndexes = expected
            if (kind === 'with negation') {
              const expectedWithoutNegation = new Set(expected)
              expectedIndexes = inputValues
                .map((_, i) => i)
                .filter(i => !expectedWithoutNegation.has(i))
            }
            expect(
              (await items).map(({ index }) => ({ index, value: inputValues[index] }))
            ).toEqual(expectedIndexes.map(index => ({ index, value: inputValues[index] })))
          })
        )
      cb(match)
    })
  }
}

export function orderableFilterTests(
  match: Match,
  valuesInAscendingOrder: readonly [unknown, unknown, unknown, unknown, unknown],
  isNullable: boolean
) {
  equalityFilterTests(match, valuesInAscendingOrder, isNullable)
  const values = isNullable ? [...valuesInAscendingOrder, null] : valuesInAscendingOrder

  match(values, { gt: values[1] }, [2, 3, 4])
  match(values, { lt: values[2] }, [0, 1])
  match(values, { lte: values[2] }, [0, 1, 2])
  match(values, { gt: values[2] }, [3, 4])
  match(values, { gte: values[2] }, [2, 3, 4])
}

export function equalityFilterTests(
  match: Match,
  inputValues: readonly [unknown, unknown, unknown, unknown, unknown],
  isNullable: boolean
) {
  const values = isNullable ? [...inputValues, null] : inputValues
  const addExpectNull = isNullable ? [5] : []
  if (isNullable) {
    match(values, { equals: null }, [5])
    match(values, { not: { equals: null } }, [0, 1, 2, 3, 4])
    match(values, { in: null }, [5])
    match(values, { notIn: null }, [0, 1, 2, 3, 4])
  } else {
    match(values, { in: null }, 'Argument `in` is missing.')
    match(values, { notIn: null }, 'Argument `notIn` is missing.')
  }
  match(values, { equals: values[2] }, [2])
  match(values, { not: { equals: values[2] } }, [0, 1, 3, 4, ...addExpectNull])

  match(values, { in: [] }, [])
  match(values, { notIn: [] }, [0, 1, 2, 3, 4, ...addExpectNull])
  match(values, { in: [values[0], values[2], values[3]] }, [0, 2, 3])
  match(values, { notIn: [values[0], values[2], values[3]] }, [1, 4, ...addExpectNull])
}

export function uniqueEqualityFilterTest(
  field: FieldTypeFunc<BaseListTypeInfo>,
  values: readonly unknown[]
) {
  const runner = filterTestRunner(field)
  test(
    'unique filter',
    runner(async ({ context }) => {
      for (const [idx, value] of values.entries()) {
        await context.db.Test.createOne({ data: { index: idx, testField: value } })
      }

      await Promise.all(
        values.map(async (testField, idx) => {
          const { index } = await query(context).test<{ index: number }>({
            where: { testField },
            query: 'index',
          })
          expect(index).toEqual(idx)
        })
      )
    })
  )
  test(
    'unique filter with null throws',
    runner(async ({ context }) => {
      await expect(
        query(context).test({ where: { testField: null }, query: 'index' })
      ).rejects.toThrow(
        'Input error: The key "testField" in TestWhereUniqueInput cannot be set to null'
      )
    })
  )
}
