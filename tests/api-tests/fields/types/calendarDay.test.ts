import { describe, expect, test } from 'vitest'
import { list } from '@keystone-6/core'
import { allowAll } from '@keystone-6/core/access'
import { calendarDay } from '@keystone-6/core/fields'
import { dbProvider, getPrismaSchema } from '../../utils.ts'
import { filterTests, orderableFilterTests, uniqueEqualityFilterTest } from './utils.ts'

for (const isNullable of [true, false]) {
  describe(`calendarDay with isNullable: ${isNullable}`, () => {
    const values = ['1979-04-12', '1980-10-01', '1990-12-31', '2000-01-20', '2020-06-10'] as const
    filterTests(calendarDay({ db: { isNullable } }), match => {
      orderableFilterTests(match, values, isNullable)
    })

    uniqueEqualityFilterTest(calendarDay({ db: { isNullable }, isIndexed: 'unique' }), values)
  })
}

test('calendarDay with a defaultValue generates a valid Prisma schema', async () => {
  const prismaSchema = await getPrismaSchema({
    lists: {
      Test: list({
        access: allowAll,
        fields: {
          dueDate: calendarDay({ defaultValue: '1970-01-01' }),
        },
      }),
    },
  })
  const fieldLine = prismaSchema.split('\n').find(line => line.trim().startsWith('dueDate '))
  expect(fieldLine?.trim().replace(/\s+/g, ' ')).toEqual(
    dbProvider === 'sqlite'
      ? 'dueDate String? @default("1970-01-01")'
      : `dueDate DateTime? @default("1970-01-01T00:00:00.000Z") @${dbProvider}.Date`
  )
})
