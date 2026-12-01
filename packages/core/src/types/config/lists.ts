import type { CacheHint } from '@apollo/cache-control-types'
import type { allIcons as KeystarIcons } from '@keystar/ui/icon/all'
import type { GArg, InferValueFromArgs } from '@graphql-ts/schema'

import type { KeystoneContext } from '../context.ts'
import type { BaseListTypeInfo } from '../type-info.ts'
import type { MaybePromise } from '../utils.ts'
import type {
  FieldAccessControl,
  ListAccessControl,
  ActionAccessControlFunction,
} from './access-control.ts'
import type { BaseFields, BaseFieldTypeInfo, FieldGraphQLOmit } from './fields.ts'
import type { ListHooks } from './hooks.ts'
import type { FieldTypeFunc } from '../next-fields.ts'

export type ActionArgumentsConfig = Record<string, GArg<any, any>>

export type ActionArgConfig<ListTypeInfo extends BaseListTypeInfo> = {
  graphql: GArg<any, any>
  ui?: {
    source?:
      | {
          itemField: ListTypeInfo['fields']
          field?: never
        }
      | {
          field: FieldTypeFunc<ListTypeInfo>
          itemField?: never
        }
  }
}

export type ActionArgsConfig<ListTypeInfo extends BaseListTypeInfo> = Record<
  string,
  ActionArgConfig<ListTypeInfo>
>

type ActionArgs<Args extends ActionArgsConfig<any> | undefined> =
  Args extends ActionArgsConfig<any>
    ? InferValueFromArgs<{ [K in keyof Args]: Args[K]['graphql'] }>
    : Record<string, never>

export type DeclaredAction<ListTypeInfo extends BaseListTypeInfo> = {
  ___defineActionsWithActionFunction: true
} & Action<ListTypeInfo, ActionArgsConfig<ListTypeInfo> | undefined>

export type Action<
  ListTypeInfo extends BaseListTypeInfo,
  Args extends ActionArgsConfig<ListTypeInfo> | undefined,
> = {
  access: ActionAccessControlFunction<ListTypeInfo>
  resolve: (
    args: {
      listKey: ListTypeInfo['key']
      actionKey: ListTypeInfo['actions']
      where: ListTypeInfo['inputs']['uniqueWhere']
      args: ActionArgs<Args>
    },
    context: KeystoneContext<ListTypeInfo['all']>
  ) => MaybePromise<ListTypeInfo['item'] | null>
  graphql?: {
    /**
     * Overrides the singular mutation name, such as `votePost`.
     * @default `{action}{list.graphql.singular}`
     */
    singular?: string
    /**
     * Overrides the plural mutation name, such as `votePosts`.
     * @default `{action}{list.graphql.plural}`
     */
    plural?: string
    /**
     * The description added to the GraphQL schema
     * @default empty
     */
    description?: string
  }
  /**
   * Defines what arguments the action should accept as input.
   * @experimental This feature is not yet stable.
   */
  args?: Args
  ui: {
    /**
     * The label used to identify the action in the Admin UI.
     */
    label: string

    /**
     * Name of an icon from `@keystar/ui/icon/all` to display alongside the action label.
     * @default null
     */
    icon?: keyof typeof KeystarIcons | null

    /**
     * The style used for the success message in the Admin UI.
     * @default 'neutral'
     */
    // TODO: ? maybe ?
    // result?: 'positive' | 'info' | 'neutral' | 'critical'

    /**
     * The locale messages used in the Admin UI, with support for the following template tags:
     * - {label}: The action label in lowercase
     * - {Label}: The action label as-is
     * - {singular}: Uses {list}.ui.singular
     * - {plural}: Uses {list}.ui.plural
     * - {singular|plural}: Uses {list}.ui.singular if {count} is 1, otherwise uses {list}.ui.plural
     * - {itemLabel}: The label of the item being acted upon
     * - {count}: The number of items being acted upon
     * - {countSuccess}: The number of items successfully acted upon
     * - {countFail}: The number of items that failed to be acted upon
     */
    messages?: {
      promptTitle?: string
      promptTitleMany?: string
      prompt?: string
      promptMany?: string
      promptConfirmLabel?: string
      promptConfirmLabelMany?: string
      fail?: string
      failMany?: string
      success?: string
      successMany?: string
    }

    itemView?: {
      /** @default `'enabled'` */
      actionMode?: MaybeItemActionFunctionWithFilter<
        'enabled' | 'disabled' | 'hidden',
        'disabled' | 'hidden',
        ListTypeInfo
      >
      /**
       * Controls what happens after the action. `'follow'` opens the returned item or the list for `null`. `'refetch'` refreshes the item in place. `'return'` opens the list view.
       * @default `'follow'`
       */
      navigation?: 'follow' | 'refetch' | 'return'

      /**
       * Controls whether to show a prompt prior to the action in the item view in the Admin UI.
       * @default false
       */
      hidePrompt?: boolean

      /**
       * Controls whether to show a toast notification after completing the action in the item view in the Admin UI.
       * @default false
       */
      hideToast?: boolean
    }
    listView?: {
      /** @default `'enabled'` */
      actionMode?: MaybeSessionFunctionWithFilter<
        'enabled' | 'disabled' | 'hidden',
        'disabled' | 'hidden',
        ListTypeInfo
      >
    }
  }
}

export type BaseActions<ListTypeInfo extends BaseListTypeInfo> = {
  /**
   * The key of the action, by default this is used to prefix the mutation in the GraphQL schema
   */
  [action: string]: DeclaredAction<ListTypeInfo>
}

export type ListConfig<ListTypeInfo extends BaseListTypeInfo> = {
  /**
   * Controls what data users of the Admin UI and GraphQL can access and change
   * @see https://keystonejs.com/guides/auth-and-access-control
   */
  access: ListAccessControl<ListTypeInfo>

  /** Maps field names to their definitions. See the [Fields API](https://keystonejs.com/docs/fields/overview). */
  fields: BaseFields<ListTypeInfo>
  fieldDefaults?: FieldDefaults<ListTypeInfo>
  actions?: BaseActions<ListTypeInfo>

  /** Options for how this list should show in the Admin UI */
  ui?: ListAdminUIConfig<ListTypeInfo>

  /**
   * Hooks to modify the behaviour of GraphQL operations at certain points
   * @see https://keystonejs.com/guides/hooks
   */
  hooks?: ListHooks<ListTypeInfo>

  graphql?: ListGraphQLConfig<ListTypeInfo>

  db?: ListDBConfig

  /**
   * Limits the list to a single item. See [Singletons](https://keystonejs.com/docs/config/lists#is-singleton).
   * @default false
   */
  isSingleton?: boolean
}

export type ListSortDescriptor<Fields extends string> = {
  field: 'id' | Fields
  direction: 'ASC' | 'DESC'
}

export type FieldDefaults<ListTypeInfo extends BaseListTypeInfo> = {
  access?: FieldAccessControl<ListTypeInfo>
  graphql?: {
    omit?: FieldGraphQLOmit
  }
  ui?: {
    createView?: {
      fieldMode?: MaybeSessionFunctionWithFilter<'edit' | 'hidden', 'hidden', ListTypeInfo>
    }
    itemView?: {
      fieldMode?: MaybeItemFunctionWithFilter<
        'edit' | 'read' | 'hidden',
        'read' | 'hidden',
        ListTypeInfo
      >
    }
    listView?: {
      fieldMode?: MaybeSessionFunction<'read' | 'hidden', ListTypeInfo>
    }
  }
}

export type ListAdminUIConfig<ListTypeInfo extends BaseListTypeInfo> = {
  /**
   * The label used to identify the list in navigation and etc.
   * Accepts a string or a synchronous/asynchronous function of the current request context.
   * @default listKey.replace(/([a-z])([A-Z])/g, '$1 $2').split(/\s|_|\-/).filter(i => i).map(upcase).join(' ');
   */
  label?: MaybeSessionFunction<string, ListTypeInfo>

  /**
   * The singular form of the list key.
   * Accepts a string or a synchronous/asynchronous function of the current request context.
   *
   * It is used in sentences like `Are you sure you want to delete these {plural}?`
   * @default pluralize.singular(label)
   */
  singular?: MaybeSessionFunction<string, ListTypeInfo>

  /**
   * The plural form of the list key.
   * Accepts a string or a synchronous/asynchronous function of the current request context.
   *
   * It is used in sentences like `Are you sure you want to delete this {singular}?`.
   * @default pluralize.plural(label)
   */
  plural?: MaybeSessionFunction<string, ListTypeInfo>

  /**
   * The path segment to identify the list in URLs.
   *
   * It must match the pattern `/^[a-z-_][a-z0-9-_]*$/`.
   * @default label.split(' ').join('-').toLowerCase()
   */
  path?: string
  /**
   * The field to use as a label in the Admin UI. If you want to base the label off more than a single field, use a virtual field and reference that field here.
   * @default 'label', if it exists, falling back to 'name', then 'title', and finally 'id', which is guaranteed to exist.
   */
  labelField?: 'id' | Exclude<ListTypeInfo['fields'], number>

  /**
   * Fields the Admin UI searches in the list view and relationship selectors. Each field must support text search. ID search is always available, so omit `id` here.
   * @default The fields that support a string `contains` filter.
   */
  searchFields?: ListTypeInfo['fields'][]

  /**
   * Hides this list from the Admin UI navigation, it only hides the list, you can still navigate directly.
   * @default false
   */
  hideNavigation?: MaybeSessionFunction<boolean, ListTypeInfo>
  /**
   * Hides the create button in the Admin UI.
   * Note that this does **not** disable creating items through the GraphQL API, it only hides the button to create an item for this list in the Admin UI.
   * @default false
   */
  hideCreate?: MaybeSessionFunction<boolean, ListTypeInfo>
  /**
   * Hides the delete button in the Admin UI.
   * Note that this does **not** disable deleting items through the GraphQL API, it only hides the button to delete an item for this list in the Admin UI.
   * @default false
   */
  hideDelete?: MaybeSessionFunction<boolean, ListTypeInfo>
  listView?: {
    /**
     * Users can override these columns in the Admin UI.
     * @default The label field followed by up to two other readable fields, excluding `id`.
     */
    initialColumns?: readonly ('id' | ListTypeInfo['fields'])[]
    /** Populates the editable filters in the list view. */
    initialFilter?: MaybeSessionFunction<
      Omit<ListTypeInfo['inputs']['where'], 'AND' | 'OR' | 'NOT'>,
      ListTypeInfo
    >
    /**
     * A hidden filter that is always applied to the list view in the Admin UI.
     * This filter is not shown in the UI and cannot be removed by users.
     *
     * Note this is _not_ access control, it is only a filter applied to the list view in the Admin UI.
     * If you want to restrict access to certain items, use access control instead.
     */
    hiddenFilter?: MaybeSessionFunction<
      ListTypeInfo['inputs']['where'] | null | undefined,
      ListTypeInfo
    >
    initialSort?: ListSortDescriptor<ListTypeInfo['fields']>

    // TODO: rename to initialItemsPerPage or initialPageSize?
    /** @default The lower of 50 and the list’s GraphQL `maxTake` */
    pageSize?: number
  }
}

export type MaybeSessionFunction<T, ListTypeInfo extends BaseListTypeInfo> =
  | T
  | ((args: {
      context: KeystoneContext<ListTypeInfo['all']>
      session?: ListTypeInfo['all']['session'] // TODO: use context.session, remove in breaking change
    }) => MaybePromise<T>)

type ConditionalFilterFieldValue<Value> = {
  equals?: Value
  in?: Value[]
  not?: {
    equals?: Value
    in?: Value[]
  }
}

// this conditional type is to avoid inconvenient type errors
// [] is just a placeholder for something that is never a valid BaseListTypeInfo so
// ListTypeInfo must be `any`
type ConditionalFilterObject<ListTypeInfo extends BaseListTypeInfo> = ListTypeInfo extends []
  ? any
  : {
      AND?: ReadonlyArray<ConditionalFilterObject<ListTypeInfo>>
      OR?: ReadonlyArray<ConditionalFilterObject<ListTypeInfo>>
      NOT?: ConditionalFilterObject<ListTypeInfo>
    } & {
      [K in keyof ListTypeInfo['inputs']['update']]?: ConditionalFilterFieldValue<
        ListTypeInfo['inputs']['update'][K]
      >
    }

export type ConditionalFilterCase<ListTypeInfo extends BaseListTypeInfo> =
  | boolean
  | ConditionalFilterObject<ListTypeInfo>

export type ConditionalFilter<
  StaticState extends string,
  Filterable extends string,
  ListTypeInfo extends BaseListTypeInfo,
> = StaticState | { [_ in Filterable]?: ConditionalFilterCase<ListTypeInfo> }

export type MaybeSessionFunctionWithFilter<
  StaticState extends string,
  Filterable extends string,
  ListTypeInfo extends BaseListTypeInfo,
> =
  | ConditionalFilter<StaticState, Filterable, ListTypeInfo>
  | ((args: {
      context: KeystoneContext<ListTypeInfo['all']>
      session?: KeystoneContext<ListTypeInfo['all']>['session']
    }) => MaybePromise<ConditionalFilter<StaticState, Filterable, ListTypeInfo>>)

export type MaybeBooleanSessionFunctionWithFilter<ListTypeInfo extends BaseListTypeInfo> =
  | ConditionalFilterCase<ListTypeInfo>
  | ((args: {
      context: KeystoneContext<ListTypeInfo['all']>
      session?: ListTypeInfo['all']['session'] // TODO: use context.session, remove in breaking change
    }) => MaybePromise<ConditionalFilterCase<ListTypeInfo>>)

export type MaybeBooleanItemFunctionWithFilter<
  ListTypeInfo extends BaseListTypeInfo,
  FieldTypeInfo extends BaseFieldTypeInfo,
> =
  | ConditionalFilterCase<ListTypeInfo>
  | ((args: {
      context: KeystoneContext<ListTypeInfo['all']>
      listKey: ListTypeInfo['key']
      fieldKey: ListTypeInfo['fields']
      item: ListTypeInfo['item'] | null
      itemField: FieldTypeInfo['item'] | null
      session?: ListTypeInfo['all']['session'] // TODO: use context.session, remove in breaking change
    }) => MaybePromise<ConditionalFilterCase<ListTypeInfo>>)

export type MaybeItemFieldFunctionWithFilter<
  StaticState extends string,
  Filterable extends string,
  ListTypeInfo extends BaseListTypeInfo,
  FieldTypeInfo extends BaseFieldTypeInfo,
> =
  | ConditionalFilter<StaticState, Filterable, ListTypeInfo>
  | ((args: {
      context: KeystoneContext<ListTypeInfo['all']>
      session?: ListTypeInfo['all']['session'] // TODO: use context.session, remove in breaking change
      listKey: ListTypeInfo['key']
      fieldKey: ListTypeInfo['fields']
      item: ListTypeInfo['item'] | null
      itemField: FieldTypeInfo['item'] | null
    }) => MaybePromise<ConditionalFilter<StaticState, Filterable, ListTypeInfo>>)

export type MaybeItemFieldFunction<
  T,
  ListTypeInfo extends BaseListTypeInfo,
  FieldTypeInfo extends BaseFieldTypeInfo,
> =
  | T
  | ((args: {
      context: KeystoneContext<ListTypeInfo['all']>
      session?: ListTypeInfo['all']['session'] // TODO: use context.session, remove in breaking change
      listKey: ListTypeInfo['key']
      fieldKey: ListTypeInfo['fields']
      item: ListTypeInfo['item'] | null
      itemField: FieldTypeInfo['item'] | null
    }) => MaybePromise<T>)

export type MaybeItemFunctionWithFilter<
  StaticState extends string,
  Filterable extends string,
  ListTypeInfo extends BaseListTypeInfo,
> =
  | ConditionalFilter<StaticState, Filterable, ListTypeInfo>
  | ((args: {
      context: KeystoneContext<ListTypeInfo['all']>
      session?: ListTypeInfo['all']['session'] // TODO: use context.session, remove in breaking change
      listKey: ListTypeInfo['key']
      item: ListTypeInfo['item'] | null
    }) => MaybePromise<ConditionalFilter<StaticState, Filterable, ListTypeInfo>>)

export type MaybeItemActionFunction<
  T extends string,
  ListTypeInfo extends BaseListTypeInfo,
> = (args: {
  context: KeystoneContext<ListTypeInfo['all']>
  session?: ListTypeInfo['all']['session'] // TODO: use context.session, remove in breaking change
  listKey: ListTypeInfo['key']
  actionKey: ListTypeInfo['actions']
  item: ListTypeInfo['item'] | null
}) => MaybePromise<T>

export type MaybeItemActionFunctionWithFilter<
  StaticState extends string,
  Filterable extends string,
  ListTypeInfo extends BaseListTypeInfo,
> =
  | ConditionalFilter<StaticState, Filterable, ListTypeInfo>
  | ((args: {
      context: KeystoneContext<ListTypeInfo['all']>
      session?: ListTypeInfo['all']['session'] // TODO: use context.session, remove in breaking change
      listKey: ListTypeInfo['key']
      actionKey: ListTypeInfo['actions']
      item: ListTypeInfo['item'] | null
    }) => MaybePromise<ConditionalFilter<StaticState, Filterable, ListTypeInfo>>)

export type ListGraphQLConfig<ListTypeInfo extends BaseListTypeInfo> = {
  /**
   * The description added to the GraphQL schema
   * @default empty
   */
  description?: string
  /** Name used for single-item queries and mutations, such as `user()` and `updateUser()`. */
  singular?: string
  /** Name used for multi-item queries and mutations, such as `users()` and `updateUsers()`. */
  plural?: string
  /** Set to `Infinity` for unlimited results. */
  maxTake?: number
  /** Apollo [cache hints](https://www.apollographql.com/docs/apollo-server/performance/caching/#in-your-resolvers-dynamic) for GraphQL queries. */
  cacheHint?: ((args: CacheHintArgs<ListTypeInfo>) => CacheHint) | CacheHint
  /** Omits generated GraphQL operations. Set to `true` to omit all operations and the list’s output type, including relationships to the list. */
  omit?:
    | boolean
    | {
        /** Omit all queries together, or opt out of single-item, multi-item, and count queries independently. */
        query?:
          | boolean
          | {
              /** Omits single-item queries and singular relationship fields. */
              one: boolean
              /** Omits multi-item queries and to-many relationship fields. */
              many: boolean
              /** Omits count queries and relationship counts. */
              count: boolean
            }
        /** Omits create mutations and the create input on relationships. */
        create?: boolean
        update?: boolean
        delete?: boolean
      }
}

export type CacheHintArgs<ListTypeInfo extends BaseListTypeInfo> =
  | {
      results: ListTypeInfo['item'][]
      operationName?: string
      meta: false
    }
  | {
      results: number
      operationName?: string
      meta: true
    }

// TODO: duplicate, merge with next-fields?
export type IdFieldConfig =
  | {
      kind: 'random'
      type?: 'String'
      bytes?: number
      encoding?: 'hex' | 'base64url'
    }
  | { kind: 'string' | 'ulid'; type?: 'String' }
  | { kind: 'cuid'; version?: 1 | 2; type?: 'String' }
  | { kind: 'uuid'; version?: 4 | 7; type?: 'String' }
  | { kind: 'nanoid'; length?: number; type?: 'String' }
  | { kind: 'autoincrement'; type?: 'Int' | 'BigInt' }
  | { kind: 'number'; type: 'Int' | 'BigInt' }

export type ListDBConfig = {
  /**
   * Requires callbacks that receive items to select fields with `selectItem`, `g.itemField`, or `g.fieldTypeOutput`.
   * @default The global `db.requireItemSelection` setting
   */
  requireItemSelection?: boolean
  /**
   * ID field for this list. With `autoincrement`, PostgreSQL and MySQL also support `type: 'BigInt'`.
   * @default The global `db.idField` setting
   */
  idField?: IdFieldConfig
  /**
   * Names the database table using [Prisma `@@map`](https://www.prisma.io/docs/reference/api-reference/prisma-schema-reference#map-1).
   * @default The list key
   */
  map?: string
  /**
   * Customise the Prisma Schema for this list. This function is passed the
   * Prisma Model for this list and should return a string containing the valid
   * Prisma Model definition.
   */
  extendPrismaSchema?: (schema: string) => string
}
