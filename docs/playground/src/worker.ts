import { getContext } from '@keystone-6/core/context'
import { createYoga } from 'graphql-yoga'
import { createPlaygroundConfig, type ConfigureScenario, type ScenarioLists } from './config.ts'
import { sqliteWasmAdapter } from './sqlite-adapter.ts'

export function startWorker(
  worker: ServiceWorkerGlobalScope,
  lists: ScenarioLists,
  prisma: unknown,
  setupSql: string,
  configure?: ConfigureScenario
) {
  const endpoint = new URL('graphql', worker.registration.scope)
  const config = createPlaygroundConfig(lists, 'sqlite', configure)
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
  const yoga = createYoga<{ headers: Headers; responseHeaders: Headers }>({
    schema: keystone.graphql.schema,
    graphqlEndpoint: endpoint.pathname,
    context: ({ headers, responseHeaders }) =>
      config.getSession ? keystone.withHeaders(headers, responseHeaders) : keystone,
    maskedErrors: false,
    graphiql: false,
  })

  // A service worker response cannot set a browser cookie. Keep the session
  // cookie in the worker for the frame that signed in, out of page storage.
  const sessions = new Map<string, string>()

  async function respond(event: FetchEvent) {
    const { request, clientId } = event
    const headers = new Headers(request.headers)
    const session = sessions.get(clientId)
    if (session) headers.set('cookie', session)
    const responseHeaders = new Headers()
    const response = await yoga.fetch(request, { headers, responseHeaders })
    const cookie = responseHeaders.get('set-cookie')?.split(';', 1)[0]
    if (cookie && clientId) {
      for (const id of sessions.keys()) {
        if (id !== clientId && !(await worker.clients.get(id))) sessions.delete(id)
      }
      if (cookie.endsWith('=')) sessions.delete(clientId)
      else sessions.set(clientId, cookie)
    }
    return response
  }

  worker.addEventListener('install', event => event.waitUntil(worker.skipWaiting()))
  worker.addEventListener('activate', event => event.waitUntil(worker.clients.claim()))
  worker.addEventListener('fetch', event => {
    const url = new URL(event.request.url)
    if (url.origin === endpoint.origin && url.pathname === endpoint.pathname) {
      event.respondWith(respond(event))
    }
  })
}
