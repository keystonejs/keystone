import { expect, it } from 'vitest'
import { dateCondition, isRelativeDate, resolveRelativeDate } from './dates.ts'

it('resolves relative dates against the current day or instant', () => {
  const now = new Date('2026-11-05T22:30:00Z')
  expect(resolveRelativeDate('today', now)).toBe('2026-11-05')
  expect(resolveRelativeDate('today-7d', now)).toBe('2026-10-29')
  expect(resolveRelativeDate('today+1w', now)).toBe('2026-11-12')
  expect(resolveRelativeDate('today-1mo', now)).toBe('2026-10-05')
  expect(resolveRelativeDate('today-1y', now)).toBe('2025-11-05')
  // Already the 6th in Sydney.
  expect(resolveRelativeDate('today[Australia/Sydney]', now)).toBe('2026-11-06[Australia/Sydney]')
  expect(new Date(resolveRelativeDate('now-24h', now)).toISOString()).toBe(
    '2026-11-04T22:30:00.000Z'
  )
  expect(isRelativeDate('today-6d')).toBe(true)
  expect(isRelativeDate('yesterday')).toBe(false)
  expect(() => resolveRelativeDate('today-3h', now)).toThrow()
  expect(() => resolveRelativeDate('now[Australia/Sydney]', now)).toThrow()
})

it('resolves zoned days into UTC bounds, including daylight saving changes', () => {
  expect(dateCondition('on', ['2026-11-01[America/New_York]'])).toEqual({
    gte: '2026-11-01T04:00:00.000Z',
    lt: '2026-11-02T05:00:00.000Z',
  })
  expect(dateCondition('between', ['2026-11-01', '2026-11-01T12:00:00Z'])).toEqual({
    gte: '2026-11-01T00:00:00.000Z',
    lte: '2026-11-01T12:00:00.000Z',
  })
  expect(() => dateCondition('on', ['2026-02-30'])).toThrow('Invalid date')
})
