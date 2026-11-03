import { useCallback, useEffect, useRef, useState } from 'react'
import { queryReferences } from './query.ts'
import type { ExpressionField } from './types.ts'
import type { RelatedItem } from './CodeMirrorEditor.tsx'

// Labels for `#id` references in a query, keyed `listKey:id`. Picked items are
// remembered immediately; typed or pasted ones are looked up shortly after they
// stop changing, and recorded as null when missing or inaccessible.
export function useReferenceLabels(
  source: string,
  fields: ExpressionField[],
  search: (field: ExpressionField, query: string, ids?: string[]) => Promise<RelatedItem[]>
) {
  const [labels, setLabels] = useState<ReadonlyMap<string, string | null>>(new Map())
  const attempted = useRef(new Set<string>())
  const remember = useCallback((listKey: string, item: RelatedItem) => {
    attempted.current.add(`${listKey}:${item.id}`)
    setLabels(previous => new Map(previous).set(`${listKey}:${item.id}`, item.label))
  }, [])
  useEffect(() => {
    const timeout = setTimeout(() => {
      const pending = new Map<string, { field: ExpressionField; ids: string[] }>()
      for (const ref of queryReferences(source, fields)) {
        const key = `${ref.listKey}:${ref.id}`
        if (attempted.current.has(key)) continue
        attempted.current.add(key)
        const group = pending.get(ref.listKey) ?? { field: ref.field, ids: [] }
        group.ids.push(ref.id)
        pending.set(ref.listKey, group)
      }
      for (const [listKey, { field, ids }] of pending)
        search(field, '', ids)
          .then(items =>
            setLabels(previous => {
              const next = new Map(previous)
              for (const id of ids)
                next.set(`${listKey}:${id}`, items.find(item => item.id === id)?.label ?? null)
              return next
            })
          )
          .catch(() => {
            // Unreachable: allow another attempt later, keeping the raw #id meanwhile.
            for (const id of ids) attempted.current.delete(`${listKey}:${id}`)
          })
    }, 300)
    return () => clearTimeout(timeout)
  }, [source, fields, search])
  return { labels, remember }
}
