import { describe, expect, it } from 'vitest'
import { controller } from '../src/fields/types/float/views/index.tsx'

const STUBCONFIG = {
  listKey: 'post',
  fieldKey: 'score',
  label: 'Score',
  description: '',
  customViews: {},
} as const

const { validate, serialize, deserialize } = controller({
  ...STUBCONFIG,
  fieldMeta: { defaultValue: null, validation: { min: null, max: null } },
})

const create = (value: string | null) => ({ kind: 'create', value }) as const

describe('float controller', () => {
  describe('validate', () => {
    it.each(['0', '2.75', '-3', '+3', '.5', '5.', '1e3', '1.5E-2', ' 7 '])('accepts %j', input => {
      expect(validate!(create(input), { isRequired: false })).toBe(true)
    })

    it.each(['abc', '2,75', '3 apples', '1.2.3', '1e', '--1', 'Infinity', '1e999', '0x10', ' '])(
      'rejects %j',
      input => {
        expect(validate!(create(input), { isRequired: false })).toBe(false)
      }
    )
  })

  describe('serialize', () => {
    it.each([0, 2.75, -1e-7, null])('preserves saved %j on update', score => {
      expect(serialize(deserialize({ score }))).toEqual({ score })
    })

    it('serializes a valid number and null', () => {
      expect(serialize(create('2.75'))).toEqual({ score: 2.75 })
      expect(serialize(create(null))).toEqual({ score: null })
    })

    it('does not truncate text that is not a number', () => {
      expect(serialize(create('2,75'))).toEqual({ score: null })
      expect(serialize(create('3 apples'))).toEqual({ score: null })
    })
  })
})
