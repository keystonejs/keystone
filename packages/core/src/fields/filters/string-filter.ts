import type { DatabaseProvider } from '../../types/core.ts'

export type StringFilterValue = {
  equals?: string | null
  in?: readonly string[] | null
  notIn?: readonly string[] | null
  lt?: string | null
  lte?: string | null
  gt?: string | null
  gte?: string | null
  contains?: string | null
  startsWith?: string | null
  endsWith?: string | null
  not?: StringFilterValue | null
  mode?: 'default' | 'insensitive' | null
}

/**
 * Prisma implements `contains`, `startsWith` and `endsWith` with SQL `LIKE`
 * and does not escape the value, so `%` and `_` in user input act as
 * wildcards instead of matching literally.
 *
 * PostgreSQL and MySQL treat `\` as the default `LIKE` escape character, so
 * escaping `\`, `%` and `_` with a backslash makes the value match literally.
 *
 * SQLite has no default escape character and Prisma does not emit an
 * `ESCAPE` clause, so there is no way to express a literal `%` or `_`
 * through Prisma's filter API. Escaping there would make the value match a
 * literal backslash followed by a wildcard, which is worse than the current
 * behaviour (searching for `a_b` would stop finding `a_b`), so values are
 * left untouched on SQLite until Prisma supports escaping.
 */
export function shouldEscapeLikePattern(provider: DatabaseProvider): boolean {
  return provider === 'postgresql' || provider === 'mysql'
}

export function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, '\\$&')
}

/**
 * Escapes `contains`, `startsWith` and `endsWith` values (including nested
 * `not` filters) in a filter for a required string field, which is otherwise
 * passed through to Prisma unchanged.
 */
export function resolveRequiredStringFilter(
  provider: DatabaseProvider,
  val: StringFilterValue | null
): StringFilterValue | null {
  if (val === null || !shouldEscapeLikePattern(provider)) {
    return val
  }
  const resolved: StringFilterValue = { ...val }
  if (typeof resolved.contains === 'string') {
    resolved.contains = escapeLikePattern(resolved.contains)
  }
  if (typeof resolved.startsWith === 'string') {
    resolved.startsWith = escapeLikePattern(resolved.startsWith)
  }
  if (typeof resolved.endsWith === 'string') {
    resolved.endsWith = escapeLikePattern(resolved.endsWith)
  }
  if (resolved.not != null) {
    resolved.not = resolveRequiredStringFilter(provider, resolved.not)
  }
  return resolved
}
