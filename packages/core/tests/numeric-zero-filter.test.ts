import { describe, expect, test } from 'vitest'
import { controller as floatController } from '../src/fields/types/float/views/index.tsx'
import { controller as integerController } from '../src/fields/types/integer/views/index.tsx'

const ZERO_OPERATORS = ['equals', 'gt', 'gte', 'lt', 'lte'] as const

describe('numeric initial filters preserve zero', () => {
  test.each(ZERO_OPERATORS)('integer %s filter keeps 0 through GraphQL', type => {
    const field = integerController({
      listKey: 'items',
      fieldKey: 'score',
      label: 'Score',
      description: '',
      customViews: {},
      fieldMeta: { validation: { min: -1, max: 1 }, defaultValue: null },
    })

    const parsed = field.filter!.parseGraphQL({ [type]: 0 } as never)
    expect(parsed).toEqual([{ type, value: 0 }])
    expect(parsed.map(filter => field.filter!.graphql(filter))).toEqual([{ score: { [type]: 0 } }])
  })

  test.each(ZERO_OPERATORS)('float %s filter keeps 0 through GraphQL', type => {
    const field = floatController({
      listKey: 'items',
      fieldKey: 'score',
      label: 'Score',
      description: '',
      customViews: {},
      fieldMeta: { validation: { min: null, max: null }, defaultValue: null },
    })

    const parsed = field.filter!.parseGraphQL({ [type]: 0 } as never)
    expect(parsed).toEqual([{ type, value: '0' }])
    expect(parsed.map(filter => field.filter!.graphql(filter))).toEqual([{ score: { [type]: 0 } }])
  })
})
