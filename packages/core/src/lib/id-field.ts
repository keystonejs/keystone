import type { GArg, GInputObjectType, InferValueFromArg } from '../graphql-ts.ts'
import type { ScalarDBField } from '../types/index.ts'
import {
  type BaseListTypeInfo,
  type DatabaseProvider,
  type FieldTypeFunc,
  type IdFieldConfig,
  fieldType,
  orderDirectionEnum,
} from '../types/index.ts'
import { allowAll } from '../access.ts'
import { objectEntriesButAssumeNoExtraProperties } from '../fields/filters/internal.ts'
import { g } from '../types/schema/index.ts'
import { userInputError } from './core/graphql-errors.ts'

function isInt(x: string) {
  if (x === '') return
  const nom = Number(x)
  if (Number.isInteger(nom)) return nom
}

function isBigInt(x: string) {
  if (x === '') return
  try {
    return BigInt(x)
  } catch {}
}

function isString(x: string) {
  if (x === '') return
  return x
}

// TODO: this should be on the user, remove in breaking change?
function isUuid(x: string) {
  if (x === '') return
  return x.toLowerCase()
}

const nonCircularFields = {
  equals: g.arg({ type: g.ID }),
  in: g.arg({ type: g.list(g.nonNull(g.ID)) }),
  notIn: g.arg({ type: g.list(g.nonNull(g.ID)) }),
  lt: g.arg({ type: g.ID }),
  lte: g.arg({ type: g.ID }),
  gt: g.arg({ type: g.ID }),
  gte: g.arg({ type: g.ID }),
}

type IDFilterType = GInputObjectType<
  typeof nonCircularFields & {
    not: GArg<typeof IDFilter>
  }
>

const IDFilter: IDFilterType = g.inputObject({
  name: 'IDFilter',
  fields: () => ({
    ...nonCircularFields,
    not: g.arg({ type: IDFilter }),
  }),
})

const filterArg = g.arg({ type: IDFilter })

const NATIVE_TYPES: {
  [k in DatabaseProvider]?: {
    [ku in IdFieldConfig['kind']]?: string
  }
} = {
  postgresql: {
    uuid: 'Uuid' as const,
  },
}

function unpack(
  i: IdFieldConfig
): Pick<ScalarDBField<'String' | 'Int' | 'BigInt', 'required'>, 'scalar' | 'default'> {
  if (i.kind === 'random') {
    const { kind, bytes, encoding } = i
    if (typeof bytes === 'number') {
      if (bytes !== bytes >>> 0) {
        throw new TypeError(`Expected positive integer for random bytes, not ${bytes}`)
      }
    }

    return {
      scalar: 'String',
      // our defaults are 32 bytes, as base64url
      //   256 / Math.log2(64) ~ 43 characters
      //
      // for case-insensitive databases that is
      //   225 bits ~ Math.log2((26 + 10 + 2) ** 43)
      default: {
        kind,
        bytes: bytes ?? 32,
        encoding: encoding ?? 'base64url',
      },
    }
  }
  const { kind, type } = i
  if (kind === 'cuid') return { scalar: 'String', default: { kind, version: i.version } }
  if (kind === 'uuid') return { scalar: 'String', default: { kind, version: i.version } }
  if (kind === 'nanoid') return { scalar: 'String', default: { kind, length: i.length } }
  if (kind === 'ulid') return { scalar: 'String', default: { kind } }
  if (kind === 'string') return { scalar: 'String', default: undefined }
  if (kind === 'number') return { scalar: type ?? 'Int', default: undefined }
  if (kind === 'autoincrement') return { scalar: type ?? 'Int', default: { kind } }
  throw new Error(`Unknown id type ${kind}`)
}

function assertNever(arg: never) {
  throw new Error('expected never')
}

export function idFieldType(config: IdFieldConfig): FieldTypeFunc<BaseListTypeInfo> {
  const kind = config.kind
  const dbFieldOptions = unpack(config)
  const parseTypeFn = {
    Int: isInt,
    BigInt: isBigInt,
    String: isString,
    UUID: isUuid, // TODO: remove in breaking change
  }[kind === 'uuid' ? 'UUID' : dbFieldOptions.scalar]

  const invalidIdMessage = `Only a ${dbFieldOptions.scalar.toLowerCase()} can be passed to id filters`

  function parseId(value: string) {
    const result = parseTypeFn(value)
    if (result === undefined) throw userInputError(invalidIdMessage)
    return result
  }

  function resolveInput(input: Exclude<InferValueFromArg<typeof filterArg>, undefined>): object {
    if (input === null) throw userInputError(invalidIdMessage)

    const where: Record<string, unknown> = {}
    for (const [key, value] of objectEntriesButAssumeNoExtraProperties(input)) {
      if (value === undefined) continue
      if (value === null) throw userInputError(invalidIdMessage)

      switch (key) {
        case 'equals':
        case 'gt':
        case 'gte':
        case 'lt':
        case 'lte':
          where[key] = parseId(value)
          break
        case 'in':
        case 'notIn':
          where[key] = value.map(parseId)
          break
        case 'not':
          where.not = resolveInput(value)
          break
        default: {
          assertNever(key)
        }
      }
    }

    return where
  }

  return meta => {
    if (
      meta.provider === 'sqlite' &&
      kind === 'autoincrement' &&
      dbFieldOptions.scalar === 'BigInt'
    ) {
      throw new Error(
        `{ kind: ${kind}, type: ${dbFieldOptions.scalar} } is not supported by SQLite`
      )
    }

    return fieldType({
      ...dbFieldOptions,
      kind: 'scalar',
      mode: 'required',
      nativeType: NATIVE_TYPES[meta.provider]?.[kind],
    })({
      ...config,

      // the ID field is always filterable and orderable
      access: {
        read: {
          item: allowAll,
          filter: allowAll, // TODO: should it be?
          order: allowAll, // TODO: should it be?
        },
      },
      graphql: { omit: false },

      input: {
        where: {
          arg: filterArg,
          resolve: resolveInput,
        },
        uniqueWhere: { arg: g.arg({ type: g.ID }), resolve: parseId },
        orderBy: { arg: g.arg({ type: orderDirectionEnum }) },
      },
      output: g.fieldTypeOutput({
        select: {},
        type: g.nonNull(g.ID),
        resolve({ value }) {
          return value.toString()
        },
      }),
      views: '@keystone-6/core/___internal-do-not-use-will-break-in-patch/admin-ui/id-field-view',
      getAdminMeta: () => ({ kind, type: dbFieldOptions.scalar }),
      ui: {
        createView: {
          fieldMode: 'hidden',
        },
        itemView: {
          fieldPosition: 'sidebar',
        },
      },
    })
  }
}
