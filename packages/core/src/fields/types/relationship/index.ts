import { g, selectFromInfo } from '../../../index.ts'
import { type ListMetaSource, getAdminMetaForRelationshipField } from '../../../lib/admin-meta.ts'
import {
  type BaseListTypeInfo,
  type CommonFieldConfig,
  type FieldTypeFunc,
  type JSONValue,
  type ListSortDescriptor,
  type MaybeItemFieldFunctionWithFilter,
  fieldType,
} from '../../../types/index.ts'
import type { controller } from './views/index.tsx'

type ListKeyFromRef<Ref extends string> = Ref extends `${infer ListKey}.${string}` ? ListKey : Ref

// This is the default display mode for Relationships
type SelectDisplayConfig<ListTypeInfo extends BaseListTypeInfo, Ref extends string> = {
  ui?: {
    /** @default `'select'` */
    displayMode?: 'select'
    /** Related-list field used for item labels. Defaults to the related list’s label field. */
    labelField?: string
    /** Related-list fields searched by the select. Each field must support text search. Defaults to the related list’s search fields. */
    searchFields?: string[]
    filter?: ListTypeInfo['all']['lists'][ListKeyFromRef<Ref>]['inputs']['where']
    /** Sort order for items in the select, such as `{ field: 'name', direction: 'ASC' }`. Defaults to the related list’s initial sort. */
    sort?: ListSortDescriptor<string>
  }
}

type CountDisplayConfig<ListTypeInfo extends BaseListTypeInfo> = {
  many: true
  ui?: {
    /** Shows the number of related items. Requires a to-many relationship and a read-only, hidden, or dynamic item view field mode. */
    displayMode: 'count'
    itemView: {
      fieldMode: ReadOnlyItemViewFieldMode<ListTypeInfo>
    }
  }
}

type TableDisplayConfig<ListTypeInfo extends BaseListTypeInfo> = {
  ref: `${string}.${string}`
  many: true
  ui?: {
    /** Shows related items in a table. Requires a two-sided to-many relationship and a read-only, hidden, or dynamic item view field mode. */
    displayMode: 'table'
    initialSort?: ListSortDescriptor<string>
    columns?: string[]

    itemView: {
      fieldMode: ReadOnlyItemViewFieldMode<ListTypeInfo>
    }
  }
}

type OneDbConfig = {
  many?: false
  db?: {
    extendPrismaSchema?: (field: string) => string
    /** Stores the foreign key in this list’s table for a two-sided relationship. Set it on one side of a one-to-one relationship. */
    foreignKey?:
      | true
      | {
          map: string
        }
  }
}

type ManyDbConfig = {
  many: true
  db?: {
    relationName?: string
    extendPrismaSchema?: (field: string) => string
  }
}

function throwIfMissingFields(
  localListMeta: ListMetaSource,
  foreignListMeta: ListMetaSource,
  refLabelField: string,
  refSearchFields: string[],
  fieldKey: string
) {
  if (!(refLabelField in foreignListMeta.fieldsByKey)) {
    throw new Error(
      `"${refLabelField}" is not a field of list "${foreignListMeta.key}", configured as labelField for "${localListMeta.key}.${fieldKey}"`
    )
  }

  for (const searchFieldKey of refSearchFields) {
    const field = foreignListMeta.fieldsByKey[searchFieldKey]
    if (!field)
      throw new Error(
        `"${searchFieldKey}" is not a field of list "${foreignListMeta.key}", configured as searchField for "${localListMeta.key}.${fieldKey}"`
      )

    if (field.search === null)
      throw new Error(
        `"${searchFieldKey}" is not a searchable field of list "${foreignListMeta.key}", configured as searchField for "${localListMeta.key}.${fieldKey}"`
      )
  }
}

type ArrayOr<T> = T | T[]

// TODO: add types based on list types
type FieldTypeInfo = {
  item: undefined
  inputs: {
    where: any
    create: JSONValue | undefined
    update: JSONValue | undefined
    uniqueWhere: undefined
    orderBy: undefined
  }
  prisma: {
    create:
      | {
          connect?: ArrayOr<{ id?: string; [key: string]: unknown }>
          create?: any
          set?: ArrayOr<{ id?: string; [key: string]: unknown }>
        }
      | undefined
      | null
    update:
      | {
          connect?: ArrayOr<{ id?: string; [key: string]: unknown }>
          create?: any
          set?: ArrayOr<{ id?: string; [key: string]: unknown }>
          disconnect?: boolean | ArrayOr<{ id?: string; [key: string]: unknown }> | undefined
        }
      | undefined
      | null
  }
}

type ReadOnlyItemViewFieldMode<ListTypeInfo extends BaseListTypeInfo> =
  MaybeItemFieldFunctionWithFilter<
    'read' | 'hidden',
    'read' | 'hidden',
    ListTypeInfo,
    FieldTypeInfo
  >

function assertReadOnlyFieldMode(
  fieldMode: unknown,
  displayMode: 'count' | 'table',
  listKey: string,
  fieldKey: string
) {
  if (fieldMode === undefined || fieldMode === 'edit') {
    throw new Error(
      `displayMode: '${displayMode}' on relationship fields requires itemView.fieldMode to be 'read', 'hidden', or a dynamic field mode but ${listKey}.${fieldKey} does not have this set`
    )
  }
}

export type RelationshipFieldConfig<
  ListTypeInfo extends BaseListTypeInfo,
  Ref extends `${keyof ListTypeInfo['all']['lists'] & string}${'' | `.${string}`}`,
> = CommonFieldConfig<ListTypeInfo, FieldTypeInfo> & {
  /** @default false */
  many?: boolean
  /** Related list key for a one-sided relationship or `List.field` for a two-sided relationship. */
  ref: Ref
  ui?: {
    /**
     * Hides the button for creating related items in the Admin UI.
     * @default false
     */
    hideCreate?: boolean
  }
} & (OneDbConfig | ManyDbConfig) &
  (
    | SelectDisplayConfig<ListTypeInfo, Ref>
    | CountDisplayConfig<ListTypeInfo>
    | TableDisplayConfig<ListTypeInfo>
  )

export function relationship<
  ListTypeInfo extends BaseListTypeInfo,
  Ref extends `${keyof ListTypeInfo['all']['lists'] & string}${'' | `.${string}`}`,
>({ ref, ...config }: RelationshipFieldConfig<ListTypeInfo, Ref>): FieldTypeFunc<ListTypeInfo> {
  const { many = false } = config
  const [foreignListKey, foreignFieldKey] = ref.split('.') as [string, string | undefined]

  return ({ fieldKey, listKey, lists }) => {
    const foreignList = lists[foreignListKey]
    if (!foreignList)
      throw new Error(`${listKey}.${fieldKey} points to ${ref}, but ${ref} doesn't exist`)

    const foreignListTypes = foreignList.types
    const commonConfig = {
      ...config,
      __ksTelemetryFieldTypeName: '@keystone-6/relationship',
      views: '@keystone-6/core/fields/types/relationship/views',
      getAdminMeta: (): Parameters<typeof controller>[0]['fieldMeta'] => {
        const adminMetaRoot = getAdminMetaForRelationshipField()
        const localListMeta = adminMetaRoot.listsByKey[listKey]
        const foreignListMeta = adminMetaRoot.listsByKey[foreignListKey]

        if (!foreignListMeta) {
          throw new Error(`The ref [${ref}] on relationship [${listKey}.${fieldKey}] is invalid`)
        }

        const refLabelField = foreignListMeta.labelField
        const refSearchFields = foreignListMeta.initialSearchFields

        const hasOmittedCreate =
          !lists[foreignListKey].types.relateTo[many ? 'many' : 'one'].create.getFields().create
        const hideCreate = config.ui?.hideCreate ?? hasOmittedCreate
        if (!hideCreate && hasOmittedCreate) {
          throw new Error(
            `${listKey}.${fieldKey} has ui.hideCreate: false, but the related list ${foreignListKey} has graphql.omit.create: true`
          )
        }

        if (config.ui?.displayMode === 'count') {
          assertReadOnlyFieldMode(config.ui.itemView?.fieldMode, 'count', listKey, fieldKey)
          return {
            displayMode: 'count',
            refListKey: foreignListKey,
            refFieldKey: foreignFieldKey,
            many,
            hideCreate,
            refLabelField,
            refSearchFields,
          }
        }

        if (config.ui?.displayMode === 'table') {
          if (!foreignFieldKey) {
            throw new Error(
              `Using a two-sided relationship (\`ref\` must specify "List.fieldKey", not just "List") is required when using displayMode: 'table' for relationship fields but ${listKey}.${fieldKey} has \`ref: ${JSON.stringify(ref)}\``
            )
          }
          assertReadOnlyFieldMode(config.ui.itemView?.fieldMode, 'table', listKey, fieldKey)
          for (const key of config.ui.columns ?? []) {
            if (!(key in foreignListMeta.fieldsByKey)) {
              throw new Error(
                `The field "${foreignListMeta.key}.${key}" does not exist, configured as a column for "${localListMeta.key}.${fieldKey}"`
              )
            }
          }
          if (config.ui.initialSort) {
            const field = foreignListMeta.fieldsByKey[config.ui.initialSort.field]
            if (!field) {
              throw new Error(
                `The field "${foreignListMeta.key}.${config.ui.initialSort.field}" does not exist, configured as the initialSort field for "${localListMeta.key}.${fieldKey}"`
              )
            }
            if (!field.isOrderable) {
              throw new Error(
                `The field "${foreignListMeta.key}.${config.ui.initialSort.field}" is not orderable, configured as the initialSort field for "${localListMeta.key}.${fieldKey}"`
              )
            }
          }
          return {
            displayMode: 'table',
            refListKey: foreignListKey,
            refFieldKey: foreignFieldKey,
            initialSort: config.ui.initialSort ?? foreignListMeta.initialSort ?? null,
            columns: config.ui.columns ?? null,
            many,
            hideCreate,
            refLabelField,
            refSearchFields,
          }
        }

        // prefer the local definition to the foreign list, if provided
        const specificRefLabelField = config.ui?.labelField ?? refLabelField
        const specificRefSearchFields = config.ui?.searchFields ?? refSearchFields
        throwIfMissingFields(
          localListMeta,
          foreignListMeta,
          specificRefLabelField,
          specificRefSearchFields,
          fieldKey
        )
        return {
          displayMode: 'select',
          refListKey: foreignListKey,
          refFieldKey: foreignFieldKey,
          many,
          hideCreate,
          refLabelField: specificRefLabelField,
          refSearchFields: specificRefSearchFields,
          filter: config.ui?.filter ?? null,
          sort: config.ui?.sort ?? foreignListMeta.initialSort ?? null,
        }
      },
    }

    if (config.many) {
      return fieldType({
        kind: 'relation',
        mode: 'many',
        list: foreignListKey,
        field: foreignFieldKey,
        relationName: config.db?.relationName,
        extendPrismaSchema: config.db?.extendPrismaSchema,
      })({
        ...commonConfig,
        input: {
          where: {
            arg: g.arg({ type: foreignListTypes.relateTo.many.where }),
            resolve(value, _context, resolve) {
              return resolve(value)
            },
          },
          create: {
            arg: g.arg({ type: foreignListTypes.relateTo.many.create }),
            async resolve(value, _context, resolve) {
              return resolve(value)
            },
          },
          update: {
            arg: g.arg({ type: foreignListTypes.relateTo.many.update }),
            async resolve(value, _context, resolve) {
              return resolve(value)
            },
          },
        },
        output: g.fieldTypeOutput({
          select: {},
          args: foreignListTypes.findManyArgs,
          type: g.list(g.nonNull(foreignListTypes.output)),
          resolve({ value }, args, context, info) {
            return value.findMany(args, selectFromInfo(context, info, foreignListKey))
          },
        }),
        extraOutputFields: {
          [`${fieldKey}Count`]: g.fieldTypeOutput({
            select: {},
            type: g.Int,
            args: {
              where: g.arg({
                type: g.nonNull(foreignListTypes.where),
                defaultValue: {},
              }),
            },
            resolve({ value }, args) {
              return value.count({
                where: args.where,
              })
            },
          }),
        },
      })
    }

    return fieldType({
      kind: 'relation',
      mode: 'one',
      list: foreignListKey,
      field: foreignFieldKey,
      foreignKey: config.db?.foreignKey,
      extendPrismaSchema: config.db?.extendPrismaSchema,
    })({
      ...commonConfig,
      input: {
        where: {
          arg: g.arg({ type: foreignListTypes.where }),
          resolve(value, _context, resolve) {
            return resolve(value)
          },
        },
        uniqueWhere: {
          arg: g.arg({ type: foreignListTypes.uniqueWhere }),
          resolve(value, _context, resolve) {
            return resolve(value)
          },
        },

        create: foreignListTypes.relateTo.one.create && {
          arg: g.arg({ type: foreignListTypes.relateTo.one.create }),
          async resolve(value, _context, resolve) {
            return resolve(value)
          },
        },

        update: foreignListTypes.relateTo.one.update && {
          arg: g.arg({ type: foreignListTypes.relateTo.one.update }),
          async resolve(value, _context, resolve) {
            return resolve(value)
          },
        },
      },
      output: g.fieldTypeOutput({
        select: {},
        type: foreignListTypes.output,
        resolve({ value }, _args, context, info) {
          return value(selectFromInfo(context, info, foreignListKey))
        },
      }),
    })
  }
}
