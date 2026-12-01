import { getNamedType, isLeafType } from 'graphql/index.js'
import {
  type BaseItem,
  type BaseListTypeInfo,
  type CommonFieldConfig,
  type FieldTypeFunc,
  type KeystoneContext,
  type ListGraphQLTypes,
  fieldType,
} from '../../../types/index.ts'
import { g } from '../../../index.ts'
import type { GArg, GField, GInputType, GObjectType, GOutputType } from '@graphql-ts/schema'
import { GNonNull } from '@graphql-ts/schema'
import type { controller } from './views/index.tsx'

type VirtualFieldGraphQLField<Item extends BaseItem, Context extends KeystoneContext> = GField<
  Item,
  any,
  GOutputType<Context>,
  unknown,
  Context
>

type FieldTypeInfo = {
  item: undefined
  inputs: {
    where: undefined
    create: undefined
    update: undefined
    uniqueWhere: undefined
    orderBy: undefined
  }
  prisma: {
    create: undefined
    update: undefined
  }
}

export type VirtualFieldConfig<ListTypeInfo extends BaseListTypeInfo> = CommonFieldConfig<
  ListTypeInfo,
  FieldTypeInfo
> & {
  /** Pass a callback to use the generated GraphQL types for other lists. */
  field:
    | VirtualFieldGraphQLField<ListTypeInfo['item'], KeystoneContext<ListTypeInfo['all']>>
    | ((lists: {
        [Key in keyof ListTypeInfo['all']['lists']]: ListGraphQLTypes<
          ListTypeInfo['all']['lists'][Key]
        >
      }) => VirtualFieldGraphQLField<ListTypeInfo['item'], KeystoneContext<ListTypeInfo['all']>>)
  unreferencedConcreteInterfaceImplementations?: readonly GObjectType<
    any,
    KeystoneContext<ListTypeInfo['all']>
  >[]
  ui?: {
    /**
     * GraphQL arguments or selections to append to the field in Admin UI queries. Supply this for a field with required arguments or a non-scalar, non-enum return type, or hide it in both the item and list views.
     *
     * ```graphql
     * query {
     *   item(where: { id: "..." }) {
     *     field${ui.query}
     *   }
     * }
     * ```
     */
    query?: string
  }
}

export function virtual<ListTypeInfo extends BaseListTypeInfo>({
  field,
  ...config
}: VirtualFieldConfig<ListTypeInfo>): FieldTypeFunc<ListTypeInfo> {
  return meta => {
    const usableField = typeof field === 'function' ? field(meta.lists) : field
    const namedType = getNamedType(usableField.type)
    const hasRequiredArgs =
      usableField.args &&
      Object.values(usableField.args as Record<string, GArg<GInputType, boolean>>).some(
        x => x.type instanceof GNonNull && x.defaultValue === undefined
      )

    if (
      (!isLeafType(namedType) || hasRequiredArgs) &&
      !config.ui?.query &&
      (config.ui?.itemView?.fieldMode !== 'hidden' || config.ui?.listView?.fieldMode !== 'hidden')
    ) {
      throw new Error(
        `${meta.listKey}.${meta.fieldKey} requires ui.query, or ui.listView.fieldMode and ui.itemView.fieldMode to be set to 'hidden'`
      )
    }

    return fieldType({ kind: 'none' })({
      ...config,
      output: g.field({
        ...(usableField as any),
        resolve({ item }, ...args) {
          return usableField.resolve!(item, ...args)
        },
      }),
      __ksTelemetryFieldTypeName: '@keystone-6/virtual',
      views: '@keystone-6/core/fields/types/virtual/views',
      getAdminMeta: (): Parameters<typeof controller>[0]['fieldMeta'] => ({
        query: config.ui?.query ?? '',
      }),
    })
  }
}
