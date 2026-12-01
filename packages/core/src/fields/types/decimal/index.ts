import type { SimpleFieldTypeInfo } from '../../../types/index.ts'
import {
  type BaseListTypeInfo,
  type CommonFieldConfig,
  type FieldTypeFunc,
  fieldType,
  orderDirectionEnum,
  Decimal,
} from '../../../types/index.ts'
import { g } from '../../../index.ts'
import { filters } from '../../filters/index.ts'
import { makeValidateHook, defaultIsRequired } from '../../non-null-graphql.ts'
import type { controller } from './views/index.tsx'

export type DecimalFieldConfig<ListTypeInfo extends BaseListTypeInfo> = CommonFieldConfig<
  ListTypeInfo,
  SimpleFieldTypeInfo<'Decimal'>
> & {
  /** @default false */
  isIndexed?: boolean | 'unique'
  /** Use a string to preserve decimal precision. */
  defaultValue?: string | null
  validation?: {
    /**
     * A required field uses a non-nullable column by default.
     * @default false
     */
    isRequired?: boolean
    min?: string
    max?: string
  }
  /**
   * Maximum total number of digits.
   * @default 18
   */
  precision?: number
  /**
   * Maximum number of digits after the decimal point.
   * @default 4
   */
  scale?: number
  db?: {
    /** @default `false` when `validation.isRequired` is set, otherwise `true` */
    isNullable?: boolean
    /** Names the database column using [Prisma `@map`](https://www.prisma.io/docs/reference/api-reference/prisma-schema-reference#map). */
    map?: string
    extendPrismaSchema?: (field: string) => string
  }
}

function safeParseDecimal(value: string | null | undefined) {
  if (value === null || value === undefined) return value
  const result = new Decimal(value)
  if (!result.isFinite()) throw new Error(`"${value}" is not finite`)
  return result
}

// TODO: https://github.com/Thinkmill/keystatic/blob/main/design-system/pkg/src/number-field/NumberField.tsx
export function decimal<ListTypeInfo extends BaseListTypeInfo>(
  config: DecimalFieldConfig<ListTypeInfo> = {}
): FieldTypeFunc<ListTypeInfo> {
  const {
    defaultValue: defaultValue_,
    isIndexed,
    precision = 18,
    scale = 4,
    validation = {},
  } = config

  const { isRequired = false, min, max } = validation
  const defaultValue = typeof defaultValue_ === 'string' ? defaultValue_ : null

  const parsedDefaultValue = safeParseDecimal(defaultValue)
  const parsedMax = safeParseDecimal(max) ?? undefined
  const parsedMin = safeParseDecimal(min) ?? undefined

  return meta => {
    if (meta.provider === 'sqlite') {
      throw new Error('The decimal field does not support sqlite')
    }
    if (!Number.isInteger(scale)) {
      throw new TypeError(
        `The scale for decimal fields must be an integer but the scale for the decimal field at ${meta.listKey}.${meta.fieldKey} is not an integer`
      )
    }
    if (!Number.isInteger(precision)) {
      throw new TypeError(
        `The precision for decimal fields must be an integer but the precision for the decimal field at ${meta.listKey}.${meta.fieldKey} is not an integer`
      )
    }
    if (scale > precision) {
      throw new Error(
        `The scale configured for decimal field at ${meta.listKey}.${meta.fieldKey} (${scale}) ` +
          `must not be larger than the field's precision (${precision})`
      )
    }
    if (defaultValue !== null && !parsedDefaultValue) {
      throw new Error(
        `${meta.listKey}.${meta.fieldKey} specifies a default value of: ${defaultValue} but it must be a valid finite number`
      )
    }
    if (min !== undefined && !parsedMin) {
      throw new Error(
        `${meta.listKey}.${meta.fieldKey} specifies validation.min: ${min} but it must be a valid finite number`
      )
    }
    if (max !== undefined && !parsedMax) {
      throw new Error(
        `${meta.listKey}.${meta.fieldKey} specifies validation.max: ${max} but it must be a valid finite number`
      )
    }
    if (parsedMin && parsedMax && parsedMin.greaterThan(parsedMax)) {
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

            const value = safeParseDecimal(resolvedData[meta.fieldKey])
            if (value != null) {
              if (parsedMin !== undefined && value.lessThan(parsedMin)) {
                addValidationError(`value must be greater than or equal to ${min}`)
              }

              if (parsedMax !== undefined && value.greaterThan(parsedMax)) {
                addValidationError(`value must be less than or equal to ${max}`)
              }
            }
          }
        : undefined
    )

    return fieldType({
      kind: 'scalar',
      mode,
      scalar: 'Decimal',
      nativeType: `Decimal(${precision}, ${scale})`,
      index: isIndexed === true ? 'index' : isIndexed || undefined,
      default:
        typeof defaultValue === 'string' ? { kind: 'literal', value: defaultValue } : undefined,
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
        uniqueWhere: isIndexed === 'unique' ? { arg: g.arg({ type: g.Decimal }) } : undefined,
        where: {
          arg: g.arg({ type: filters[meta.provider].Decimal[mode] }),
          resolve: mode === 'optional' ? filters.resolveCommon : undefined,
        },
        create: {
          arg: g.arg({
            type: g.Decimal,
            defaultValue: parsedDefaultValue,
          }),
          resolve(val) {
            if (val === undefined) return parsedDefaultValue
            return val
          },
        },
        update: { arg: g.arg({ type: g.Decimal }) },
        orderBy: { arg: g.arg({ type: orderDirectionEnum }) },
      },
      output: g.fieldTypeOutput({
        type: g.Decimal,
        select: {},
        resolve({ value }) {
          if (value === null) return null
          const val: Decimal & { scaleToPrint?: number } = new Decimal(value)
          val.scaleToPrint = scale
          return val
        },
      }),
      __ksTelemetryFieldTypeName: '@keystone-6/decimal',
      views: '@keystone-6/core/fields/types/decimal/views',
      getAdminMeta(): Parameters<typeof controller>[0]['fieldMeta'] {
        return {
          validation: {
            max: max ?? null,
            min: min ?? null,
          },
          defaultValue,
        }
      },
    })
  }
}
