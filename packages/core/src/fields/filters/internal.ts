import type { DatabaseProvider } from '../../types/core.ts'
import { escapeLikePattern, shouldEscapeLikePattern } from './string-filter.ts'

export * as postgresql from './providers/postgresql.ts'
export * as sqlite from './providers/sqlite.ts'
export * as mysql from './providers/mysql.ts'
export { resolveRequiredStringFilter } from './string-filter.ts'

type EntriesAssumingNoExtraProps<T> = {
  [Key in keyof T]-?: [Key, T[Key]]
}[keyof T][]

export const objectEntriesButAssumeNoExtraProperties: <T>(
  obj: T
) => EntriesAssumingNoExtraProps<T> = Object.entries as any

type CommonFilter<T> = {
  equals?: T | null
  in?: readonly T[] | null
  notIn?: readonly T[] | null
  lt?: T | null
  lte?: T | null
  gt?: T | null
  gte?: T | null
  contains?: T | null
  startsWith?: T | null
  endsWith?: T | null
  not?: CommonFilter<T> | null
}

function internalResolveFilter(
  entries: EntriesAssumingNoExtraProps<CommonFilter<any>>,
  mode: 'default' | 'insensitive' | undefined,
  escapeLike: boolean
): object {
  const entry = entries.shift()
  if (entry === undefined) return {}
  const [key, val] = entry
  if (val == null) {
    return {
      AND: [{ [key]: val }, internalResolveFilter(entries, mode, escapeLike)],
    }
  }
  switch (key) {
    case 'equals':
    case 'lt':
    case 'lte':
    case 'gt':
    case 'gte':
    case 'in': {
      return {
        AND: [
          { [key]: val, mode },
          { not: null },
          internalResolveFilter(entries, mode, escapeLike),
        ],
      }
    }
    case 'contains':
    case 'startsWith':
    case 'endsWith': {
      const value = escapeLike && typeof val === 'string' ? escapeLikePattern(val) : val
      return {
        AND: [
          { [key]: value, mode },
          { not: null },
          internalResolveFilter(entries, mode, escapeLike),
        ],
      }
    }

    case 'notIn': {
      return {
        AND: [
          {
            NOT: [
              internalResolveFilter(
                objectEntriesButAssumeNoExtraProperties({ in: val }),
                mode,
                escapeLike
              ),
            ],
          },
          internalResolveFilter(entries, mode, escapeLike),
        ],
      }
    }
    case 'not': {
      return {
        AND: [
          {
            NOT: [
              internalResolveFilter(objectEntriesButAssumeNoExtraProperties(val), mode, escapeLike),
            ],
          },
          internalResolveFilter(entries, mode, escapeLike),
        ],
      }
    }
  }
}

export function resolveCommon(val: CommonFilter<any> | null) {
  if (val === null) return null
  return internalResolveFilter(objectEntriesButAssumeNoExtraProperties(val), undefined, false)
}

export function resolveString(
  provider: DatabaseProvider,
  val: (CommonFilter<string> & { mode?: 'default' | 'insensitive' | null }) | null
) {
  if (val === null) return null
  const { mode, ...value } = val
  return internalResolveFilter(
    objectEntriesButAssumeNoExtraProperties(value),
    mode ?? undefined,
    shouldEscapeLikePattern(provider)
  )
}
