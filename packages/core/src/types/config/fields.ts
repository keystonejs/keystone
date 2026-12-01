import type { CacheHint } from '@apollo/cache-control-types'
import type { KeystoneContext } from '../index.ts'
import type { FieldTypeFunc } from '../next-fields.ts'
import type { BaseListTypeInfo } from '../type-info.ts'
import type { FieldAccessControl } from './access-control.ts'
import type { FieldHooks } from './hooks.ts'
import type {
  MaybeBooleanSessionFunctionWithFilter,
  MaybeItemFieldFunction,
  MaybeItemFieldFunctionWithFilter,
  MaybeSessionFunction,
  MaybeSessionFunctionWithFilter,
} from './lists.ts'

export type BaseFields<ListTypeInfo extends BaseListTypeInfo> = {
  [key: string]: FieldTypeFunc<ListTypeInfo>
}

export type FilterOrderArgs<ListTypeInfo extends BaseListTypeInfo> = {
  context: KeystoneContext<ListTypeInfo['all']>
  session?: ListTypeInfo['all']['session']
  listKey: ListTypeInfo['key']
  fieldKey: ListTypeInfo['fields']
}

export type BaseFieldTypeInfo = {
  item: any
  inputs: {
    create: any
    update: any
    where: any
    uniqueWhere: any
    orderBy: any
  }
  prisma: {
    create: any
    update: any
  }
}

/** Controls which generated GraphQL types include the field. Set to `true` to omit the field from all inputs and outputs. */
export type FieldGraphQLOmit =
  | boolean
  | {
      /**
       * Omit item output, filtering, and ordering together, or configure each independently.
       * @default false
       */
      read?:
        | boolean
        | {
            /** Omit the field from item output. */
            item?: boolean
            /** Omit the field from filter inputs. */
            filter?: boolean
            /** Omit the field from order inputs. */
            order?: boolean
          }
      /**
       * Omit the field from create inputs.
       * @default false
       */
      create?: boolean
      /**
       * Omit the field from update inputs.
       * @default false
       */
      update?: boolean
    }

/** Configuration shared by all fields. */
export type CommonFieldConfig<
  ListTypeInfo extends BaseListTypeInfo,
  FieldTypeInfo extends BaseFieldTypeInfo,
> = {
  /** Controls who can read and write the field. See the [Access Control API](https://keystonejs.com/docs/config/access-control#field-access-control). */
  access?: FieldAccessControl<ListTypeInfo>
  /** Functions that run at stages of the mutation lifecycle. See the [Hooks API](https://keystonejs.com/docs/config/hooks). */
  hooks?: FieldHooks<ListTypeInfo, FieldTypeInfo>
  ui?: {
    /** @default A human-readable form of the field name */
    label?: MaybeSessionFunction<string, ListTypeInfo>
    description?: MaybeSessionFunction<string, ListTypeInfo>
    /** Module path resolved relative to where `keystone start` runs. The module replaces or extends field components. See [Custom Field Views](https://keystonejs.com/docs/guides/custom-field-views). */
    views?: string
    createView?: {
      /** @default The list or group field default, otherwise `'edit'` */
      fieldMode?: MaybeSessionFunctionWithFilter<'edit' | 'hidden', 'hidden', ListTypeInfo>
      /** Shows the required indicator in the Admin UI. Configure validation to enforce a value. */
      isRequired?: MaybeBooleanSessionFunctionWithFilter<ListTypeInfo>
    }
    itemView?: {
      /**
       * If the callback depends on the item, return `'read'` when `item` is `null`. Returning `'hidden'` at that point prevents Keystone from fetching the field for the item page.
       *
       * Use [field access control](https://keystonejs.com/docs/config/access-control#field-access-control) to protect field values.
       * @default The list or group field default, otherwise `'edit'`
       */
      fieldMode?: MaybeItemFieldFunctionWithFilter<
        'edit' | 'read' | 'hidden',
        'read' | 'hidden',
        ListTypeInfo,
        FieldTypeInfo
      >
      /**
       * In the sidebar, the field appears below the ID.
       * @default `'form'`
       */
      fieldPosition?: MaybeItemFieldFunction<'form' | 'sidebar', ListTypeInfo, FieldTypeInfo>
      /** Shows the required indicator in the Admin UI. Configure validation to enforce a value. */
      isRequired?: MaybeBooleanSessionFunctionWithFilter<ListTypeInfo>
    }
    listView?: {
      /** @default The list or group field default, otherwise `'read'` */
      fieldMode?: MaybeSessionFunction<'read' | 'hidden', ListTypeInfo>
    }
  }
  graphql?: {
    /** Apollo [cache hints](https://www.apollographql.com/docs/apollo-server/performance/caching/#in-your-resolvers-dynamic) for GraphQL queries. */
    cacheHint?: CacheHint
    /** Controls which GraphQL types use a non-null field. Set to `true` to enable all three operations. */
    isNonNull?:
      | boolean
      | {
          /**
           * Read access control must allow access to the field. For nullable scalar columns, also configure validation or database nullability.
           * @default false
           */
          read?: boolean
          /**
           * Exposes the field’s default value in the GraphQL schema. Ensure that callers who can create an item can set the field.
           * @default false
           */
          create?: boolean
          /**
           * The Admin UI includes the field in updates even when unchanged.
           * @default false
           */
          update?: boolean
        }

    omit?: FieldGraphQLOmit
  }
}
