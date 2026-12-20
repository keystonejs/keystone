import { randomUUID } from 'node:crypto'
import type { SqlDriverAdapterFactory } from '@prisma/client/runtime/client'

type Connection = Awaited<ReturnType<SqlDriverAdapterFactory['connect']>>
type Transaction = Awaited<ReturnType<Connection['startTransaction']>>
type SqlQuery = Parameters<Connection['queryRaw']>[0]

// Prisma's SQLite LIKE does not set an escape character.
// Tag only Keystone's literal text filters, so direct Prisma queries and raw SQL retain their original behaviour.
const prefix = `__keystone_literal_like_${randomUUID()}__`

export function markSqliteLikePattern(value: string) {
  return /[\\%_]/.test(value) ? prefix + value : value
}

function isMarked(value: unknown): value is string {
  return typeof value === 'string' && value.startsWith(prefix)
}

export function rewriteSqliteLikeQuery(query: SqlQuery): SqlQuery {
  if (!query.args.some(isMarked)) return query

  const tokens = [
    ...query.sql.matchAll(
      /'(?:''|[^'])*'|"(?:""|[^"])*"|`(?:``|[^`])*`|\[[^\]]*\]|--[^\r\n]*|\/\*[\s\S]*?\*\/|\?\d*|\|\||[a-zA-Z_][a-zA-Z0-9_$]*|[^\s]/g
    ),
  ]
    .filter(token => !token[0].startsWith('--') && !token[0].startsWith('/*'))
    .map(token => ({ text: token[0], end: token.index + token[0].length, parameter: -1 }))

  let parameter = 0
  for (const token of tokens) {
    if (token.text === '?') token.parameter = parameter++
  }
  if (parameter !== query.args.length) {
    throw new Error('Unsupported SQLite parameter syntax in a Keystone literal text filter')
  }

  const args = [...query.args]
  const insertions: number[] = []
  for (let i = 0; i < tokens.length; i++) {
    if (tokens[i].text.toUpperCase() !== 'LIKE' || tokens[i + 1]?.text !== '(') continue
    let j = i + 2
    const leadingWildcard = tokens[j]?.text === "'%'" && tokens[j + 1]?.text === '||'
    if (leadingWildcard) j += 2
    const placeholder = tokens[j++]
    if (placeholder?.text !== '?' || !isMarked(args[placeholder.parameter])) continue
    const trailingWildcard = tokens[j]?.text === '||' && tokens[j + 1]?.text === "'%'"
    if (trailingWildcard) j += 2
    if ((!leadingWildcard && !trailingWildcard) || tokens[j]?.text !== ')') continue

    const value = args[placeholder.parameter] as string
    args[placeholder.parameter] = value.slice(prefix.length).replace(/[\\%_]/g, '\\$&')
    insertions.push(tokens[j].end)
  }

  if (args.some(isMarked)) {
    throw new Error('Unsupported Prisma SQLite LIKE expression in a Keystone literal text filter')
  }

  let sql = query.sql
  for (const end of insertions.reverse()) {
    sql = sql.slice(0, end) + " ESCAPE '\\'" + sql.slice(end)
  }
  return { ...query, sql, args }
}

function queryable(
  connection: Pick<Connection, 'provider' | 'adapterName' | 'queryRaw' | 'executeRaw'>
) {
  return {
    provider: connection.provider,
    adapterName: connection.adapterName,
    queryRaw: (query: SqlQuery) => connection.queryRaw(rewriteSqliteLikeQuery(query)),
    executeRaw: (query: SqlQuery) => connection.executeRaw(rewriteSqliteLikeQuery(query)),
  }
}

function wrapTransaction(transaction: Transaction): Transaction {
  return {
    ...queryable(transaction),
    options: transaction.options,
    commit: transaction.commit.bind(transaction),
    rollback: transaction.rollback.bind(transaction),
    createSavepoint: transaction.createSavepoint?.bind(transaction),
    rollbackToSavepoint: transaction.rollbackToSavepoint?.bind(transaction),
    releaseSavepoint: transaction.releaseSavepoint?.bind(transaction),
  }
}

export function wrapSqliteLikeAdapter(adapter: SqlDriverAdapterFactory): SqlDriverAdapterFactory {
  return {
    provider: adapter.provider,
    adapterName: adapter.adapterName,
    async connect() {
      const connection = await adapter.connect()
      return {
        ...queryable(connection),
        executeScript: connection.executeScript.bind(connection),
        dispose: connection.dispose.bind(connection),
        getConnectionInfo: connection.getConnectionInfo?.bind(connection),
        async startTransaction(isolationLevel) {
          return wrapTransaction(await connection.startTransaction(isolationLevel))
        },
      }
    },
  }
}
