import type { Server } from 'node:http'
import type { ListenOptions } from 'node:net'

import type { ApolloServerOptions } from '@apollo/server'
import type { Options as BodyParserOptions } from 'body-parser'
import type { CorsOptions } from 'cors'
import type express from 'express'
import type { GraphQLSchema } from 'graphql/index.js'

import type { BaseKeystoneTypeInfo, DatabaseProvider, KeystoneContext } from '../index.ts'
import type { MaybePromise } from '../utils.ts'
import type { FieldAccessControl, ListAccessControl } from './access-control.ts'
import type { BaseFields } from './fields.ts'
import type { FieldHooks, ListHooks } from './hooks.ts'
import type {
  IdFieldConfig,
  ListConfig,
  ListGraphQLConfig,
  MaybeItemFunctionWithFilter,
  MaybeSessionFunction,
} from './lists.ts'

export type * from './access-control.ts'
export type * from './fields.ts'
export type * from './lists.ts'

export type ListDefaults = {
  /** Default GraphQL omissions and maximum page size for lists. A list’s boolean `omit` replaces the default. An object inherits any operations it does not specify. An unset `maxTake` inherits the default. Set it to `Infinity` for an unlimited list. */
  graphql?: Pick<ListGraphQLConfig<any>, 'omit' | 'maxTake'>
}

export type KeystoneConfigPre<TypeInfo extends BaseKeystoneTypeInfo = BaseKeystoneTypeInfo> = {
  types?: {
    path: string
  }

  db: KeystoneConfigDb<TypeInfo>
  graphql?: KeystoneConfigGraphql<TypeInfo>
  lists: Record<string, ListConfig<any>>
  listDefaults?: ListDefaults
  server?: KeystoneConfigServer<TypeInfo>
  getSession?: KeystoneConfigGetSession<TypeInfo>

  /** Telemetry boolean to disable telemetry for this project */
  telemetry?: boolean

  ui?: KeystoneConfigUi<TypeInfo>
}

type KeystoneConfigDb<TypeInfo extends BaseKeystoneTypeInfo> = {
  provider: DatabaseProvider
  /** Include the adapter for your database. */
  prismaClientOptions: () => NonNullable<TypeInfo['prismaClientOptions']>
  /** Runs after connecting to the database. Use it for startup tasks such as seeding. */
  onConnect?: (context: KeystoneContext<TypeInfo>) => Promise<void>
  /**
   * Override this with `db.idField` on a list. With `autoincrement`, PostgreSQL and MySQL also support `type: 'BigInt'`.
   * @default `{ kind: 'cuid' }`
   */
  idField?: IdFieldConfig
  /**
   * Requires callbacks that receive items to select their fields with `selectItem`, `g.itemField`, or `g.fieldTypeOutput`. This allows Keystone to fetch only the required columns.
   * @default false
   */
  requireItemSelection?: boolean
  /**
   * Output directory for the generated Prisma Client.
   * @default `'generated/prisma'`
   */
  prismaClientPath?: string
  /** Path for Keystone's generated Prisma schema. @default 'schema.prisma' */
  prismaSchemaPath?: string

  extendPrismaSchema?: (schema: string) => string
  extendPrismaClient?: (client: any) => any
}

type KeystoneConfigGraphql<TypeInfo extends BaseKeystoneTypeInfo> = {
  /** The path of the GraphQL API endpoint. @default '/api/graphql' */
  path?: string
  /**
   * The CORS configuration to use on the GraphQL API endpoint.
   * @default { origin: 'https://studio.apollographql.com', credentials: true }
   */
  cors?: CorsOptions
  bodyParser?: BodyParserOptions
  /**
   * - `true` - Add `ApolloServerPluginLandingPageGraphQLPlayground` to the Apollo Server plugins
   * - `false` - Add `ApolloServerPluginLandingPageDisabled` to the Apollo Server plugins
   * - `'apollo'` - Do not add any plugins to the Apollo config, this will use [Apollo Sandbox](https://www.apollographql.com/docs/apollo-server/testing/build-run-queries/#apollo-sandbox)
   * @default process.env.NODE_ENV !== 'production'
   */
  playground?: boolean | 'apollo'
  /**
   *  Additional options to pass into the ApolloServer constructor.
   *  @see https://www.apollographql.com/docs/apollo-server/api/apollo-server/#constructor
   */
  apolloConfig?: Partial<ApolloServerOptions<KeystoneContext<TypeInfo>>>
  /**
   * When an error is returned from the GraphQL API, Apollo can include a stacktrace
   * indicating where the error occurred. When Keystone is processing mutations, it
   * will sometimes captures more than one error at a time, and then group these into
   * a single error returned from the GraphQL API. Each of these errors will include
   * a stacktrace.
   *
   * In general both categories of stacktrace are useful for debugging while developing,
   * but should not be exposed in production, and this is the default behaviour of Keystone.
   *
   * You can use the `debug` option to change this behaviour. A use case for this
   * would be if you need to send the stacktraces to a log, but do not want to return them
   * from the API. In this case you could set `debug: true` and use
   * `apolloConfig.formatError` to log the stacktraces and then strip them out before
   * returning the error.
   *
   * ```ts
   * graphql: {
   *   debug: true,
   *   apolloConfig: {
   *     formatError: err => {
   *       console.error(err)
   *       delete err.extensions?.errors
   *       delete err.extensions?.exception?.errors
   *       delete err.extensions?.exception?.stacktrace
   *       return err
   *     },
   *   },
   * }
   * ```
   *
   * @default process.env.NODE_ENV !== 'production'
   */
  debug?: boolean

  /**
   * The path to GraphQL schema
   * @default 'schema.graphql'
   */
  schemaPath?: string

  extendGraphqlSchema?: KeystoneConfigExtendGraphqlSchema
}

type KeystoneConfigServer<TypeInfo extends BaseKeystoneTypeInfo> = {
  /** Options for the [Express CORS middleware](https://www.npmjs.com/package/cors#configuration-options). Set to `true` to allow origins and credentials with Keystone’s defaults. Omit it to disable the middleware. */
  cors?: boolean | CorsOptions

  /** Use this to mount additional routes or middleware. */
  extendExpressApp?: (
    app: express.Express,
    context: KeystoneContext<TypeInfo>
  ) => MaybePromise<void>

  /** Use this to attach handlers such as a WebSocket server. In `keystone dev` it runs once at startup. */
  extendHttpServer?: (server: Server, context: KeystoneContext<TypeInfo>) => MaybePromise<void>
} & (
  | {
      /**
       * The CLI uses `PORT` when set.
       * @default 3000
       */
      port?: number
    }
  | {
      /** Socket or port options passed to [Node’s server.listen()](https://nodejs.org/api/net.html#serverlistenoptions-callback). */
      options?: ListenOptions
    }
)

/** Reads request headers from `context.req` and returns an application-specific session object, or `undefined` for a request without a session. You can set response headers on `context.res` when it is available. See the [Session API](https://keystonejs.com/docs/config/session). */
type KeystoneConfigGetSession<TypeInfo extends BaseKeystoneTypeInfo> = (args: {
  context: KeystoneContext<TypeInfo>
}) => Promise<(TypeInfo['session'] & object) | undefined>

type KeystoneConfigUi<TypeInfo extends BaseKeystoneTypeInfo> = {
  /** @default false */
  isDisabled?: boolean

  /** Controls access to the Admin UI. When `getSession` is configured, the default requires a session. Otherwise the default allows access. */
  isAccessAllowed?: (context: KeystoneContext<TypeInfo>) => MaybePromise<boolean>

  /**
   * Paths that bypass the Admin UI access check.
   * @default `[]`
   */
  publicPages?: readonly string[]

  /** The Base Path for Keystones Admin UI */
  basePath?: string

  /** Returns files to write or copy when Keystone builds the Admin UI. See [Custom Admin UI Pages](https://keystonejs.com/docs/guides/custom-admin-ui-pages) for adding pages directly. */
  getAdditionalFiles?: () => MaybePromise<readonly AdminFileToWrite[]>

  /** Runs before serving an Admin UI page and can return a redirect. */
  pageMiddleware?: (args: {
    context: KeystoneContext<TypeInfo>
    wasAccessAllowed: boolean
    basePath: string
  }) => MaybePromise<{ kind: 'redirect'; to: string } | void>
}

type KeystoneConfigExtendGraphqlSchema = (schema: GraphQLSchema) => GraphQLSchema

export type KeystoneConfig<TypeInfo extends BaseKeystoneTypeInfo = BaseKeystoneTypeInfo> = {
  types: KeystoneConfigPre<TypeInfo>['types']
  db: Required<KeystoneConfigPre<TypeInfo>['db']>
  graphql: NonNullable<KeystoneConfigPre<TypeInfo>['graphql']> & {
    path: string
  }
  lists: {
    [listKey: string]: {
      listKey: string
    } & Required<KeystoneConfigPre<TypeInfo>['lists'][string]>
  }
  listDefaults: {
    graphql: NonNullable<ListDefaults['graphql']>
  }
  server: Omit<Required<NonNullable<KeystoneConfigPre<TypeInfo>['server']>>, 'cors' | 'port'> & {
    cors: CorsOptions | null
    options: ListenOptions
  }
  getSession: KeystoneConfigPre<TypeInfo>['getSession']
  telemetry: boolean
  ui: NonNullable<Required<KeystoneConfigPre<TypeInfo>['ui']>>
}

export type { BaseFields, ListConfig, MaybeItemFunctionWithFilter, MaybeSessionFunction }

export type AdminFileToWrite =
  | { mode: 'write'; src: string; outputPath: string }
  | { mode: 'copy'; inputPath: string; outputPath: string }

export type { FieldAccessControl, FieldHooks, ListAccessControl, ListHooks }
