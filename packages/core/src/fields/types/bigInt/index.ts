import type { SimpleFieldTypeInfo } from '../../../types/index.ts'
import {
  type BaseListTypeInfo,
  type CommonFieldConfig,
  type FieldTypeFunc,
  fieldType,
  orderDirectionEnum,
} from '../../../types/index.ts'
import { g } from '../../../index.ts'
import { filters } from '../../filters/index.ts'
import { resolveDbNullable, makeValidateHook, defaultIsRequired } from '../../non-null-graphql.ts'
import type { controller } from './views/index.tsx'

export type BigIntFieldConfig<ListTypeInfo extends BaseListTypeInfo> = CommonFieldConfig<
  ListTypeInfo,
  SimpleFieldTypeInfo<'BigInt'>
> & {
  /** @default false */
  isIndexed?: boolean | 'unique'
  /** `autoincrement` requires PostgreSQL and a non-nullable column. */
  defaultValue?: bigint | null | { kind: 'autoincrement' }
  validation?: {
    /**
     * A required field uses a non-nullable column by default.
     * @default false
     */
    isRequired?: boolean
    /** @default `-(2n ** 63n)` */
    min?: bigint
    /** @default `2n ** 63n - 1n` */
    max?: bigint
  }
  db?: {
    /** @default `false` when `validation.isRequired` is set, otherwise `true` */
    isNullable?: boolean
    /** Names the database column using [Prisma `@map`](https://www.prisma.io/docs/reference/api-reference/prisma-schema-reference#map). */
    map?: string
    extendPrismaSchema?: (field: string) => string
  }
}

// for a signed 64-bit integer
const MAX_INT = 9223372036854775807n
const MIN_INT = -9223372036854775808n

// TODO: https://github.com/Thinkmill/keystatic/blob/main/design-system/pkg/src/number-field/NumberField.tsx
export function bigInt<ListTypeInfo extends BaseListTypeInfo>(
  config: BigIntFieldConfig<ListTypeInfo> = {}
): FieldTypeFunc<ListTypeInfo> {
  const { defaultValue: defaultValue_ = null, isIndexed, validation = {} } = config

  const { isRequired = false, min, max } = validation
  const defaultValue =
    typeof defaultValue_ === 'bigint' ? defaultValue_ : (defaultValue_?.kind ?? null)

  return meta => {
    if (defaultValue === 'autoincrement') {
      if (meta.provider === 'sqlite' || meta.provider === 'mysql') {
        throw new Error(
          `${meta.listKey}.${meta.fieldKey} specifies defaultValue: { kind: 'autoincrement' }, this is not supported on ${meta.provider}`
        )
      }
      const isNullable = resolveDbNullable(validation, config.db)
      if (isNullable !== false) {
        throw new Error(
          `${meta.listKey}.${meta.fieldKey} specifies defaultValue: { kind: 'autoincrement' } but doesn't specify db.isNullable: false.\n` +
            `Having nullable autoincrements on Prisma currently incorrectly creates a non-nullable column so it is not allowed.\n` +
            `https://github.com/prisma/prisma/issues/8663`
        )
      }
      if (isRequired) {
        throw new Error(
          `${meta.listKey}.${meta.fieldKey} defaultValue: { kind: 'autoincrement' } conflicts with validation.isRequired: true`
        )
      }
    }
    if (
      // TODO: prefer typescript only?
      defaultValue !== null &&
      defaultValue !== 'autoincrement' &&
      typeof defaultValue !== 'bigint'
    ) {
      throw new Error(
        `${meta.listKey}.${meta.fieldKey} specifies a default value of: ${defaultValue} but it must be a valid finite number`
      )
    }
    if (min !== undefined && typeof min !== 'bigint') {
      throw new Error(
        `${meta.listKey}.${meta.fieldKey} specifies validation.min: ${min} but it must be a bigint`
      )
    }
    if (max !== undefined && typeof max !== 'bigint') {
      throw new Error(
        `${meta.listKey}.${meta.fieldKey} specifies validation.max: ${max} but it must be a bigint`
      )
    }
    if (min !== undefined && (min > MAX_INT || min < MIN_INT)) {
      throw new Error(
        `${meta.listKey}.${meta.fieldKey} specifies validation.min: ${min} which is outside of the range of a 64-bit signed integer`
      )
    }
    if (max !== undefined && (max > MAX_INT || max < MIN_INT)) {
      throw new Error(
        `${meta.listKey}.${meta.fieldKey} specifies validation.max: ${max} which is outside of the range of a 64-bit signed integer`
      )
    }
    if (min !== undefined && max !== undefined && min > max) {
      throw new Error(
        `${meta.listKey}.${meta.fieldKey} specifies a validation.max that is less than the validation.min, and therefore has no valid options`
      )
    }

    const hasAdditionalValidation = min !== undefined || max !== undefined
    const { mode, validate } = makeValidateHook(
      meta,
      config,
      hasAdditionalValidation
        ? ({ resolvedData, operation, addValidationError }) => {
            if (operation === 'delete') return

            const value = resolvedData[meta.fieldKey]
            if (typeof value === 'bigint') {
              if (min !== undefined && value < min) {
                addValidationError(`value must be greater than or equal to ${min}`)
              }

              if (max !== undefined && value > max) {
                addValidationError(`value must be less than or equal to ${max}`)
              }
            }
          }
        : undefined
    )

    return fieldType({
      kind: 'scalar',
      mode,
      scalar: 'BigInt',
      index: isIndexed === true ? 'index' : isIndexed || undefined,
      default:
        typeof defaultValue === 'bigint'
          ? { kind: 'literal', value: defaultValue }
          : defaultValue === 'autoincrement'
            ? { kind: 'autoincrement' }
            : undefined,
      map: config.db?.map,
      extendPrismaSchema: config.db?.extendPrismaSchema,
    })({
      ...config,
      ...defaultIsRequired(config, isRequired),
      hooks: {
        ...config.hooks,
        validate,
      },
      input: {
        uniqueWhere: isIndexed === 'unique' ? { arg: g.arg({ type: g.BigInt }) } : undefined,
        where: {
          arg: g.arg({ type: filters[meta.provider].BigInt[mode] }),
          resolve: mode === 'optional' ? filters.resolveCommon : undefined,
        },
        create: {
          arg: g.arg({
            type: g.BigInt,
            defaultValue: typeof defaultValue === 'bigint' ? defaultValue : undefined,
          }),
          resolve(value) {
            if (value === undefined) {
              if (defaultValue === 'autoincrement') return null
              return defaultValue
            }
            return value
          },
        },
        update: { arg: g.arg({ type: g.BigInt }) },
        orderBy: { arg: g.arg({ type: orderDirectionEnum }) },
      },
      output: g.field({ type: g.BigInt }),
      __ksTelemetryFieldTypeName: '@keystone-6/bigInt',
      views: '@keystone-6/core/fields/types/bigInt/views',
      getAdminMeta(): Parameters<typeof controller>[0]['fieldMeta'] {
        return {
          validation: {
            min: min?.toString() ?? `${MIN_INT}`,
            max: max?.toString() ?? `${MAX_INT}`,
          },
          defaultValue: typeof defaultValue === 'bigint' ? defaultValue.toString() : defaultValue,
        }
      },
    })
  }
}
