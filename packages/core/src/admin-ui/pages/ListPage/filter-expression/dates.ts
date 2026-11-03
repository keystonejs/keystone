import { parseDate } from '@internationalized/date'
import { resolveRelativeDate } from './relative-dates.ts'
export { isRelativeDate, resolveRelativeDate } from './relative-dates.ts'

// A date value is a calendar day (`2026-11-05`, optionally `[timezone]`, or a
// relative `today…`) or an instant (an ISO timestamp with an offset, or `now…`).
type Point = { kind: 'day'; start: Date; end: Date } | { kind: 'instant'; at: Date }

function point(raw: string, now: Date): Point {
  const value = resolveRelativeDate(raw, now)
  const day = /^(\d{4}-\d\d-\d\d)(?:\[([^\]]+)\])?$/.exec(value)
  if (day) {
    try {
      const date = parseDate(day[1])
      const zone = day[2] ?? 'UTC'
      return { kind: 'day', start: date.toDate(zone), end: date.add({ days: 1 }).toDate(zone) }
    } catch {
      throw new Error(day[2] ? `Unknown timezone or date “${raw}”.` : `Invalid date “${raw}”.`)
    }
  }
  if (/^\d{4}-\d\d-\d\dT.*(?:Z|[+-]\d\d:\d\d)$/.test(value)) {
    const at = new Date(value)
    if (Number.isFinite(at.getTime())) return { kind: 'instant', at }
  }
  throw new Error('Use a date (2026-11-05), a timestamp with a timezone, or today/now (today-7d).')
}

export type DateComparison = 'on' | 'after' | 'onOrAfter' | 'before' | 'onOrBefore' | 'between'

// Days compare as whole days: `>2026-11-05` starts on the 6th, `<=2026-11-05`
// includes all of the 5th, and `a..b` includes both ends.
export function dateCondition(
  comparison: DateComparison,
  values: string[],
  now = new Date()
): Record<string, string> {
  const [first, last] = values.map(value => point(value, now))
  const iso = (date: Date) => date.toISOString()
  const start = (p: Point) => (p.kind === 'day' ? p.start : p.at)
  switch (comparison) {
    case 'on':
      return first.kind === 'day'
        ? { gte: iso(first.start), lt: iso(first.end) }
        : { equals: iso(first.at) }
    case 'after':
      return first.kind === 'day' ? { gte: iso(first.end) } : { gt: iso(first.at) }
    case 'onOrAfter':
      return { gte: iso(start(first)) }
    case 'before':
      return { lt: iso(start(first)) }
    case 'onOrBefore':
      return first.kind === 'day' ? { lt: iso(first.end) } : { lte: iso(first.at) }
    case 'between': {
      if (start(last) < start(first)) throw new Error('The end must not be before the start.')
      return last.kind === 'day'
        ? { gte: iso(start(first)), lt: iso(last.end) }
        : { gte: iso(start(first)), lte: iso(last.at) }
    }
  }
}
