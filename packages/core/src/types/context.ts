import type { DocumentNode, ExecutionResult, GraphQLSchema } from 'graphql/index.js'
import type { TypedDocumentNode } from '@graphql-typed-document-node/core'
import type { InitialisedList } from '../lib/core/initialise-lists.ts'
import type { BaseKeystoneTypeInfo, BaseListTypeInfo } from './type-info.ts'
import type { MaybePromise } from './utils.ts'
import type { FieldSelection, SelectedItem } from './item-selection.ts'

export type KeystoneContext<TypeInfo extends BaseKeystoneTypeInfo = BaseKeystoneTypeInfo> = {
  /** CRUD operations for each list. Returns internal items suitable for use in GraphQL resolvers. */
  db: KeystoneDbAPI<TypeInfo['lists']>
  graphql: KeystoneGraphQLAPI
  /** The underlying Prisma Client. Access through it bypasses Keystone access control. */
  prisma: TypeInfo['prisma']
  // note this using the method syntax is important because we want TypeInfo['dbProvider'] to be bivariant, not contravariant
  // essentially so you don't get errors when assigning between contexts, this is technically unsound in the same way arrays in TS are unsound,
  // but not doing this would make things much harder to use
  /** Runs the callback with a context backed by a Prisma transaction. Forwards options to Prisma’s `$transaction`. */
  transaction<T>(
    f: (context: KeystoneContext<TypeInfo>) => MaybePromise<T>,
    options?: {
      maxWait?: number
      timeout?: number
      isolationLevel?: {
        sqlite: 'Serializable'
        mysql: 'ReadUncommitted' | 'ReadCommitted' | 'RepeatableRead' | 'Serializable'
        postgresql: 'ReadUncommitted' | 'ReadCommitted' | 'RepeatableRead' | 'Serializable'
      }[TypeInfo['dbProvider']]
    }
  ): Promise<T>

  /** Incoming request headers. */
  req?: Headers
  /** Outgoing response headers. Unavailable on read-only contexts. */
  res?: Headers
  /** The session returned by `getSession`, or `undefined` for a request without a session. */
  session?: TypeInfo['session']
  /**
   * Creates a context and loads its session using `getSession`. Request headers are cloned.
   * Response headers are shared with derived contexts. Omit them for a read-only context
   * without the ability to set response cookies.
   */
  withHeaders: (req: Headers, res?: Headers) => Promise<KeystoneContext<TypeInfo>>
  /** Creates a context with the supplied session. */
  withSession: (session?: TypeInfo['session']) => KeystoneContext<TypeInfo>

  // privilege escalation
  /** Creates a context with access to lists and fields excluded by `graphql.omit`. */
  internal: () => KeystoneContext<TypeInfo> // WARNING: name may change
  /** Creates a context that bypasses Keystone access control. */
  sudo: () => KeystoneContext<TypeInfo>

  /**
   * WARNING: may change in patch
   */
  __internal: {
    sudo: boolean
    lists: Record<string, InitialisedList>
    prisma: {
      DbNull: unknown
      JsonNull: unknown
    }
  }
}

// List item API

type UniqueWhereInput<ListTypeInfo extends BaseListTypeInfo> =
  false extends ListTypeInfo['isSingleton']
    ? { readonly where: ListTypeInfo['inputs']['uniqueWhere'] }
    : { readonly where?: ListTypeInfo['inputs']['uniqueWhere'] }

type DbSelection<Item> = FieldSelection<Item>
type ExactDbSelection<Item, Selection> = Selection extends undefined
  ? undefined
  : Selection & { [Key in Exclude<keyof Selection, keyof Item & string>]: never }
type SelectedDbColumns<Item, Selection> =
  Selection extends DbSelection<Item> ? SelectedItem<Item, Selection> : Item

type DbAPI<ListTypeInfo extends BaseListTypeInfo> = {
  findMany<
    const Selection extends DbSelection<ListTypeInfo['item']> | undefined = undefined,
  >(args?: {
    readonly where?: ListTypeInfo['inputs']['where']
    readonly take?: number
    readonly skip?: number
    readonly orderBy?:
      | ListTypeInfo['inputs']['orderBy']
      | readonly ListTypeInfo['inputs']['orderBy'][]
    readonly cursor?: ListTypeInfo['inputs']['uniqueWhere']
    readonly select?: ExactDbSelection<ListTypeInfo['item'], Selection>
  }): Promise<readonly SelectedDbColumns<ListTypeInfo['item'], Selection>[]>
  findOne<const Selection extends DbSelection<ListTypeInfo['item']> | undefined = undefined>(
    args: UniqueWhereInput<ListTypeInfo> & {
      readonly select?: ExactDbSelection<ListTypeInfo['item'], Selection>
    }
  ): Promise<SelectedDbColumns<ListTypeInfo['item'], Selection> | null>
  count(args?: { readonly where?: ListTypeInfo['inputs']['where'] }): Promise<number>
  updateOne<const Selection extends DbSelection<ListTypeInfo['item']> | undefined = undefined>(
    args: UniqueWhereInput<ListTypeInfo> & {
      readonly data: ListTypeInfo['inputs']['update']
      readonly select?: ExactDbSelection<ListTypeInfo['item'], Selection>
    }
  ): Promise<SelectedDbColumns<ListTypeInfo['item'], Selection>>
  updateMany<
    const Selection extends DbSelection<ListTypeInfo['item']> | undefined = undefined,
  >(args: {
    readonly data: readonly (UniqueWhereInput<ListTypeInfo> & {
      readonly data: ListTypeInfo['inputs']['update']
    })[]
    readonly select?: ExactDbSelection<ListTypeInfo['item'], Selection>
  }): Promise<SelectedDbColumns<ListTypeInfo['item'], Selection>[]>
  createOne<
    const Selection extends DbSelection<ListTypeInfo['item']> | undefined = undefined,
  >(args: {
    readonly data: ListTypeInfo['inputs']['create']
    readonly select?: ExactDbSelection<ListTypeInfo['item'], Selection>
  }): Promise<SelectedDbColumns<ListTypeInfo['item'], Selection>>
  createMany<
    const Selection extends DbSelection<ListTypeInfo['item']> | undefined = undefined,
  >(args: {
    readonly data: readonly ListTypeInfo['inputs']['create'][]
    readonly select?: ExactDbSelection<ListTypeInfo['item'], Selection>
  }): Promise<SelectedDbColumns<ListTypeInfo['item'], Selection>[]>
  deleteOne<const Selection extends DbSelection<ListTypeInfo['item']> | undefined = undefined>(
    args: UniqueWhereInput<ListTypeInfo> & {
      readonly select?: ExactDbSelection<ListTypeInfo['item'], Selection>
    }
  ): Promise<SelectedDbColumns<ListTypeInfo['item'], Selection>>
  deleteMany<
    const Selection extends DbSelection<ListTypeInfo['item']> | undefined = undefined,
  >(args: {
    readonly where: readonly ListTypeInfo['inputs']['uniqueWhere'][]
    readonly select?: ExactDbSelection<ListTypeInfo['item'], Selection>
  }): Promise<SelectedDbColumns<ListTypeInfo['item'], Selection>[]>
}

export type KeystoneDbAPI<ListsTypeInfo extends Record<string, BaseListTypeInfo>> = {
  [Key in keyof ListsTypeInfo]: DbAPI<ListsTypeInfo[Key]>
}

// GraphQL API

export type KeystoneGraphQLAPI = {
  schema: GraphQLSchema
  /** Executes an operation and returns its data. Throws the first GraphQL error, if any. */
  run: <TData, TVariables extends Record<string, any>>(
    args: GraphQLExecutionArguments<TData, TVariables>
  ) => Promise<TData>
  /** Executes an operation and returns the complete result, including data and errors. */
  raw: <TData, TVariables extends Record<string, any>>(
    args: GraphQLExecutionArguments<TData, TVariables>
  ) => Promise<ExecutionResult<TData>>
}

type GraphQLExecutionArguments<TData, TVariables> = {
  /** A typed document supplies the result and variables types. */
  query: string | DocumentNode | TypedDocumentNode<TData, TVariables>
  variables?: TVariables
}
