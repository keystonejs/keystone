import { useRef, useState } from 'react'
import { Calendar, RangeCalendar } from '@keystar/ui/calendar'
import { DateField } from '@keystar/ui/date-time'
import { tokenSchema } from '@keystar/ui/style'
import {
  parseDate,
  parseAbsolute,
  toCalendarDate,
  getLocalTimeZone,
  type CalendarDate,
} from '@internationalized/date'
import type { DateContext } from './cursor.ts'
import { isRelativeDate, resolveRelativeDate } from './relative-dates.ts'

// Presets insert relative values, so a saved or shared query keeps meaning
// "the last 7 days" rather than the dates it was created on.
const rangePresets: [label: string, start: string, end: string][] = [
  ['Today', 'today', 'today'],
  ['Yesterday', 'today-1d', 'today-1d'],
  ['Last 7 days', 'today-6d', 'today'],
  ['Last 30 days', 'today-29d', 'today'],
  ['Last 90 days', 'today-89d', 'today'],
]
const datePresets: [label: string, value: string][] = [
  ['Today', 'today'],
  ['7 days ago', 'today-7d'],
  ['30 days ago', 'today-30d'],
  ['A year ago', 'today-1y'],
]

function calendarDate(raw: string | undefined, zone: string) {
  try {
    const value = raw && resolveRelativeDate(raw)
    return value
      ? value.includes('T')
        ? toCalendarDate(parseAbsolute(value, zone))
        : parseDate(value.slice(0, 10))
      : null
  } catch {
    return null
  }
}

export function DateFilterPicker({
  context,
  onChoose,
  onClose,
  timezone,
  onTimezoneChange,
}: {
  context: DateContext & { x: number; y: number }
  timezone: 'UTC' | 'local'
  onTimezoneChange: (timezone: 'UTC' | 'local') => void
  onChoose: (values: string[], close?: boolean) => void
  onClose: () => void
}) {
  const committed = useRef(false)
  const zone = timezone === 'UTC' ? 'UTC' : getLocalTimeZone()
  const [start, setStart] = useState<CalendarDate | null>(() =>
    calendarDate(context.values[0], zone)
  )
  const [end, setEnd] = useState<CalendarDate | null>(() =>
    calendarDate(context.values[1] ?? context.values[0], zone)
  )
  const range = start && end && start.compare(end) <= 0 ? { start, end } : null
  function choose(
    first: CalendarDate | null,
    last: CalendarDate | null,
    selectedZone = zone,
    close = true
  ) {
    if (committed.current) return
    if (!first || (context.range && (!last || first.compare(last) > 0))) return
    if (close) committed.current = true
    // Days are written as dates, with the timezone when it isn't UTC.
    const day = (date: CalendarDate) =>
      date.toString() + (selectedZone === 'UTC' ? '' : `[${selectedZone}]`)
    onChoose(context.range && last ? [day(first), day(last)] : [day(first)], close)
  }
  return (
    <div
      role="dialog"
      aria-label={`${context.field.label} ${context.range ? 'date range' : 'date'}`}
      onKeyDown={event => {
        if (event.key === 'Escape') {
          event.preventDefault()
          event.stopPropagation()
          onClose()
        }
      }}
      style={{
        position: 'absolute',
        top: context.y,
        left: context.x,
        zIndex: 40,
        padding: 12,
        borderRadius: 8,
        border: `1px solid ${tokenSchema.color.border.neutral}`,
        background: tokenSchema.color.background.canvas,
        boxShadow: '0 4px 16px #0003',
        width: 'max-content',
        maxWidth: '100%',
      }}
    >
      <div style={{ marginBottom: 8, fontSize: 12 }}>
        {context.field.label}
        {context.range ? ' · inclusive dates' : ''}
      </div>
      <label
        style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8, fontSize: 12 }}
      >
        Timezone
        <select
          aria-label="Timezone"
          value={timezone}
          onChange={event => {
            const next = event.target.value as 'UTC' | 'local'
            onTimezoneChange(next)
            const nextZone = next === 'UTC' ? 'UTC' : getLocalTimeZone()
            // Keep relative values relative; only their timezone changes.
            if (context.values.length && context.values.every(isRelativeDate)) {
              const suffix = nextZone === 'UTC' ? '' : `[${nextZone}]`
              onChoose(
                context.values.map(value => value.replace(/\[[^\]]*\]$/, '') + suffix),
                false
              )
              return
            }
            choose(start, end, nextZone, false)
          }}
          style={{
            color: tokenSchema.color.foreground.neutral,
            background: tokenSchema.color.background.surface,
            border: `1px solid ${tokenSchema.color.border.neutral}`,
            borderRadius: 4,
            padding: 4,
          }}
        >
          <option value="UTC">UTC</option>
          <option value="local">Local ({getLocalTimeZone()})</option>
        </select>
      </label>
      <div style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
        <DateField
          label={context.range ? 'Start date' : 'Date'}
          value={start}
          onChange={value => {
            setStart(value)
            choose(value, end)
          }}
        />
        {context.range && (
          <DateField
            label="End date"
            value={end}
            onChange={value => {
              setEnd(value)
              choose(start, value)
            }}
          />
        )}
      </div>
      <div
        role="group"
        aria-label="Relative dates"
        style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginBottom: 8, maxWidth: 320 }}
      >
        {(context.range
          ? rangePresets.map(([label, ...values]) => [label, values] as const)
          : datePresets.map(([label, value]) => [label, [value]] as const)
        ).map(([label, values]) => {
          const suffix = zone === 'UTC' ? '' : `[${zone}]`
          const inserted = values.map(value => value + suffix)
          // A one-day range is written as that day.
          const written = inserted[1] === inserted[0] ? [inserted[0]] : inserted
          const active =
            written.length === context.values.length &&
            written.every((value, index) => context.values[index] === value)
          return (
            <button
              key={label}
              type="button"
              aria-pressed={active}
              // Keep focus in the editor so choosing a preset is one edit, not a
              // blur (which formats and applies) followed by an edit.
              onMouseDown={event => event.preventDefault()}
              onClick={() => {
                if (committed.current) return
                committed.current = true
                onChoose(inserted)
              }}
              style={{
                font: 'inherit',
                fontSize: 12,
                padding: '2px 8px',
                borderRadius: 999,
                cursor: 'pointer',
                border: `1px solid ${active ? tokenSchema.color.border.accent : tokenSchema.color.border.neutral}`,
                background: active
                  ? tokenSchema.color.background.accent
                  : tokenSchema.color.background.surface,
                color: active
                  ? tokenSchema.color.foreground.accent
                  : tokenSchema.color.foreground.neutral,
              }}
            >
              {label}
            </button>
          )
        })}
      </div>
      {context.range ? (
        <RangeCalendar
          aria-label="Date range"
          value={range}
          onChange={value => {
            setStart(value.start)
            setEnd(value.end)
            choose(value.start, value.end)
          }}
        />
      ) : (
        <Calendar
          aria-label="Date"
          value={start}
          onChange={value => {
            setStart(value)
            choose(value, end)
          }}
        />
      )}
    </div>
  )
}
