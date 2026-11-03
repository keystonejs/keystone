import { fromDate, toCalendarDate } from '@internationalized/date'

const relativeUnits = { h: 'hours', d: 'days', w: 'weeks', mo: 'months', y: 'years' } as const
const relativePattern = /^(today|now)(?:([+-])(\d+)(h|d|w|mo|y))?(?:\[([^\]]+)\])?$/

export function isRelativeDate(value: string) {
  return relativePattern.test(value)
}

// Relative values stay relative in the source (and so in URLs and saved views)
// and are resolved each time the query compiles. `today` resolves to a calendar
// date, in UTC or in the bracketed timezone like other date values; `now`
// resolves to an instant.
export function resolveRelativeDate(value: string, now = new Date()): string {
  const match = relativePattern.exec(value)
  if (!match) return value
  const [, anchor, sign, amount, unit, zone] = match
  const offset = sign
    ? { [relativeUnits[unit as keyof typeof relativeUnits]]: Number(sign + amount) }
    : {}
  if (anchor === 'now') {
    if (zone) throw new Error('now is an instant; it does not take a timezone.')
    return fromDate(now, 'UTC').add(offset).toAbsoluteString()
  }
  if (unit === 'h') throw new Error('Offset today by d, w, mo or y. Use now for hours.')
  try {
    const date = toCalendarDate(fromDate(now, zone ?? 'UTC')).add(offset)
    return date.toString() + (zone ? `[${zone}]` : '')
  } catch {
    throw new Error(`Unknown timezone “${zone}”.`)
  }
}
