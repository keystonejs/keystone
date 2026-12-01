import {
  ColumnTypeEnum as Column,
  DriverAdapterError,
  type ArgType,
  type ColumnType,
  type SqlDriverAdapter,
  type SqlDriverAdapterFactory,
  type SqlQuery,
} from '@prisma/driver-adapter-utils'
import initSqlite, {
  type BindableValue,
  type Database,
  type PreparedStatement,
  type Sqlite3Static,
} from '@sqlite.org/sqlite-wasm'

const info = { provider: 'sqlite', adapterName: 'sqlite-wasm' } as const
let sqliteReady: Promise<Sqlite3Static> | undefined

// The WASM module accepts Emscripten options, which are absent from its declaration.
const initSqliteWithOptions: (options: { locateFile(): string }) => Promise<Sqlite3Static> =
  initSqlite

export function sqliteWasmAdapter(schema: string, wasm: URL): SqlDriverAdapterFactory {
  return {
    ...info,
    async connect() {
      sqliteReady ??= initSqliteWithOptions({ locateFile: () => wasm.href }).catch(error => {
        sqliteReady = undefined
        throw error
      })
      const sqlite = await sqliteReady
      const db = new sqlite.oo1.DB(':memory:')
      try {
        db.exec('PRAGMA foreign_keys = ON')
        db.exec(schema)
        return connect(sqlite, db)
      } catch (error) {
        db.close()
        throw error
      }
    },
  }
}

const declaredTypes: Record<string, ColumnType> = {
  INT: Column.Int32,
  INTEGER: Column.Int32,
  BIGINT: Column.Int64,
  FLOAT: Column.Float,
  REAL: Column.Double,
  DOUBLE: Column.Double,
  DECIMAL: Column.Numeric,
  BOOLEAN: Column.Boolean,
  TEXT: Column.Text,
  DATE: Column.Date,
  TIME: Column.Time,
  DATETIME: Column.DateTime,
  TIMESTAMP: Column.DateTime,
  JSON: Column.Json,
  JSONB: Column.Json,
  BLOB: Column.Bytes,
}

function bindValue(value: unknown, type: ArgType | undefined): BindableValue {
  if (value == null) return null
  if (value instanceof Date) return value.toISOString()
  if (typeof value === 'string') {
    switch (type?.scalarType) {
      case 'int':
      case 'float':
      case 'decimal':
        return Number(value)
      case 'bigint':
        return BigInt(value)
      case 'bytes':
        return Uint8Array.from(atob(value), character => character.charCodeAt(0))
      default:
        return value
    }
  }
  if (type?.scalarType === 'json') return JSON.stringify(value)
  if (
    typeof value === 'number' ||
    typeof value === 'bigint' ||
    typeof value === 'boolean' ||
    value instanceof Uint8Array ||
    value instanceof ArrayBuffer
  ) {
    return value
  }
  throw new DriverAdapterError({
    kind: 'InvalidInputValue',
    message: 'Unsupported SQLite parameter',
  })
}

function connect(sqlite: Sqlite3Static, db: Database): SqlDriverAdapter {
  const { capi } = sqlite
  const storageTypes: Partial<Record<number, ColumnType>> = {
    [capi.SQLITE_INTEGER]: Column.Int64,
    [capi.SQLITE_FLOAT]: Column.Double,
    [capi.SQLITE_TEXT]: Column.Text,
    [capi.SQLITE_BLOB]: Column.Bytes,
  }
  let available = Promise.resolve()

  // Prisma transactions span multiple calls. Give each transaction exclusive use of this connection.
  async function acquire() {
    const previous = available
    const { promise, resolve } = Promise.withResolvers<void>()
    available = promise
    await previous
    return resolve
  }

  async function exclusively<T>(run: () => T | Promise<T>) {
    const release = await acquire()
    try {
      return await run()
    } finally {
      release()
    }
  }

  function runSql<T>(run: () => T): T {
    if (!db.isOpen()) throw new DriverAdapterError({ kind: 'ConnectionClosed' })
    try {
      return run()
    } catch (error) {
      if (!(error instanceof sqlite.SQLite3Error)) throw error
      const { resultCode, message } = error
      switch (resultCode) {
        case capi.SQLITE_CONSTRAINT_UNIQUE:
        case capi.SQLITE_CONSTRAINT_PRIMARYKEY:
        case capi.SQLITE_CONSTRAINT_ROWID:
          throw new DriverAdapterError({
            kind: 'UniqueConstraintViolation',
            originalMessage: message,
          })
        case capi.SQLITE_CONSTRAINT_NOTNULL:
          throw new DriverAdapterError({
            kind: 'NullConstraintViolation',
            originalMessage: message,
          })
        case capi.SQLITE_CONSTRAINT_FOREIGNKEY:
          throw new DriverAdapterError({
            kind: 'ForeignKeyConstraintViolation',
            originalMessage: message,
          })
        default:
          throw new DriverAdapterError({ kind: 'sqlite', extendedCode: resultCode, message })
      }
    }
  }

  function withStatement<T>(query: SqlQuery, run: (statement: PreparedStatement) => T) {
    return runSql(() => {
      const statement = db.prepare(query.sql)
      try {
        if (query.args.length)
          statement.bind(query.args.map((arg, index) => bindValue(arg, query.argTypes[index])))
        return run(statement)
      } finally {
        statement.finalize()
      }
    })
  }

  function executeScript(sql: string) {
    runSql(() => db.exec(sql))
  }

  const queryable = {
    async queryRaw(query: SqlQuery) {
      return withStatement(query, statement => {
        const columnNames = statement.columnCount ? statement.getColumnNames() : []
        const columnTypes = columnNames.map((_, index) => {
          const name = capi.sqlite3_column_decltype(statement, index)
          return name ? declaredTypes[name.split('(', 1)[0].trim().toUpperCase()] : undefined
        })
        const rows = []
        while (statement.step()) {
          rows.push(
            statement.get([]).map((value, index) => {
              if (value === null) return null
              const type = (columnTypes[index] ??=
                storageTypes[capi.sqlite3_column_type(statement, index)])
              if (
                type === Column.DateTime &&
                (typeof value === 'number' || typeof value === 'bigint')
              ) {
                return new Date(Number(value)).toISOString()
              }
              return typeof value === 'bigint' ? value.toString() : value
            })
          )
        }
        return {
          columnNames,
          columnTypes: columnTypes.map(type => type ?? Column.Int32),
          rows,
          lastInsertId: capi.sqlite3_stmt_readonly(statement)
            ? undefined
            : capi.sqlite3_last_insert_rowid(db).toString(),
        }
      })
    },
    async executeRaw(query: SqlQuery) {
      return withStatement(query, statement => {
        const before = db.changes(true)
        while (statement.step()) {
          // Drain statements with RETURNING before counting changes.
        }
        return db.changes(true) === before ? 0 : db.changes()
      })
    },
  }

  return {
    ...info,
    queryRaw: query => exclusively(() => queryable.queryRaw(query)),
    executeRaw: query => exclusively(() => queryable.executeRaw(query)),
    executeScript: sql => exclusively(() => executeScript(sql)),
    dispose: () =>
      exclusively(() => {
        db.close()
      }),
    async startTransaction(isolationLevel) {
      if (isolationLevel && isolationLevel !== 'SERIALIZABLE') {
        throw new DriverAdapterError({ kind: 'InvalidIsolationLevel', level: isolationLevel })
      }
      const release = await acquire()
      try {
        executeScript('BEGIN')
      } catch (error) {
        release()
        throw error
      }

      let active = true
      function checkActive() {
        if (!active) {
          throw new DriverAdapterError({
            kind: 'TransactionAlreadyClosed',
            cause: 'Transaction is closed',
          })
        }
      }
      async function finish(commit: boolean) {
        if (!active) return
        try {
          if (commit) executeScript('COMMIT')
        } finally {
          active = false
          try {
            if (!capi.sqlite3_get_autocommit(db)) executeScript('ROLLBACK')
          } catch (error) {
            db.close()
            throw error
          } finally {
            release()
          }
        }
      }
      async function savepoint(command: string, name: string) {
        checkActive()
        executeScript(`${command} "${name.replaceAll('"', '""')}"`)
      }
      return {
        ...info,
        options: { usePhantomQuery: true },
        async queryRaw(query) {
          checkActive()
          return queryable.queryRaw(query)
        },
        async executeRaw(query) {
          checkActive()
          return queryable.executeRaw(query)
        },
        commit: () => finish(true),
        rollback: () => finish(false),
        createSavepoint: name => savepoint('SAVEPOINT', name),
        rollbackToSavepoint: name => savepoint('ROLLBACK TO SAVEPOINT', name),
        releaseSavepoint: name => savepoint('RELEASE SAVEPOINT', name),
      }
    },
  }
}
