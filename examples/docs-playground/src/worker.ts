import { getContext } from '@keystone-6/core/context'
import { createYoga, renderGraphiQL } from 'graphql-yoga'
import { createPlaygroundConfig, type ScenarioLists } from './config.ts'
import { sqliteWasmAdapter } from './sqlite-adapter.ts'

export function startWorker(
  worker: ServiceWorkerGlobalScope,
  lists: ScenarioLists,
  prisma: unknown,
  setupSql: string,
  defaultQuery: string | undefined
) {
  const endpoint = new URL('graphql', worker.registration.scope)
  const config = createPlaygroundConfig(lists)
  const keystone = getContext(
    {
      ...config,
      db: {
        ...config.db,
        prismaClientOptions: () => ({
          adapter: sqliteWasmAdapter(setupSql, new URL('../_assets/sqlite3.wasm', endpoint)),
        }),
      },
    },
    prisma
  )
  const yoga = createYoga({
    schema: keystone.graphql.schema,
    graphqlEndpoint: endpoint.pathname,
    context: () => keystone,
    maskedErrors: false,
    graphiql: { title: 'Keystone GraphiQL', defaultQuery },
    renderGraphiQL: options =>
      renderGraphiQL(options ?? {})
        .replaceAll(/https:\/\/unpkg\.com\/@graphql-yoga\/graphiql@[^/]+\/dist\//g, '../_graphiql/')
        .replace(
          '<link rel=icon href=https://raw.githubusercontent.com/dotansimha/graphql-yoga/main/website/public/favicon.ico>',
          ''
        ),
  })

  worker.addEventListener('install', event => event.waitUntil(worker.skipWaiting()))
  worker.addEventListener('activate', event => event.waitUntil(worker.clients.claim()))
  worker.addEventListener('fetch', event => {
    const url = new URL(event.request.url)
    if (url.origin === endpoint.origin && url.pathname === endpoint.pathname) {
      event.respondWith(yoga.fetch(event.request))
    }
  })
}
