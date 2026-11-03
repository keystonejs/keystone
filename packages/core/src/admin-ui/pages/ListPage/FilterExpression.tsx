import { useCallback, useEffect, useRef, useState } from 'react'
import type { EditorView } from '@codemirror/view'
import { tokenSchema } from '@keystar/ui/style'
import { DateFilterPicker } from './filter-expression/DateFilterPicker.tsx'
import { gql, useApolloClient } from '../../apollo.ts'
import { useKeystone } from '../../context.tsx'
import { withTrailingSpace, type ExpressionField } from './filter-expression/language.ts'
import {
  validInput,
  isFilterObject,
  filterToExpression,
  type InputType,
} from './filter-expression/json-filter.ts'
import { useRelationshipSearch } from './filter-expression/useRelationshipSearch.ts'
import { compileQuery } from './filter-expression/query.ts'
import { useReferenceLabels } from './filter-expression/useReferenceLabels.ts'
import { CodeMirrorEditor, type EditorDateContext } from './filter-expression/CodeMirrorEditor.tsx'

export function FilterExpression({
  listKey,
  fields,
  value,
  onApply,
}: {
  listKey: string
  fields: ExpressionField[]
  value: string
  onApply: (expression: string) => void
}) {
  const [dateContext, setDateContext] = useState<EditorDateContext | null>(null)
  const [dateTimezone, setDateTimezone] = useState<'UTC' | 'local'>('UTC')
  const [dismissedDate, setDismissedDate] = useState('')
  const [draft, setDraft] = useState(() => withTrailingSpace(value))
  const [regionFocused, setRegionFocused] = useState(false)
  const editor = useRef<EditorView | null>(null)
  const { lists } = useKeystone()
  const client = useApolloClient()
  const inputTypes = useRef<Promise<Map<string, InputType>> | null>(null)
  const importFilter = useCallback(
    async (value: Record<string, unknown>) => {
      if (!isFilterObject(value)) return undefined
      inputTypes.current ??= client
        .query<{ __schema: { types: InputType[] } }>({
          query: gql`
            query FilterPasteInputTypes {
              __schema {
                types {
                  kind
                  name
                  enumValues {
                    name
                  }
                  inputFields {
                    name
                    type {
                      kind
                      name
                      ofType {
                        kind
                        name
                        ofType {
                          kind
                          name
                          ofType {
                            kind
                            name
                          }
                        }
                      }
                    }
                  }
                }
              }
            }
          `,
        })
        .then(result => new Map((result.data?.__schema.types ?? []).map(type => [type.name, type])))
      const types = await inputTypes.current
      return validInput(
        value,
        { kind: 'INPUT_OBJECT', name: lists[listKey].graphql.names.whereInputName },
        types
      )
        ? filterToExpression(value, fields)
        : undefined
    },
    [client, listKey, lists, fields]
  )
  useEffect(() => {
    setDraft(previous => (previous.trim() === value.trim() ? previous : withTrailingSpace(value)))
  }, [value])
  const { search: fetchItems } = useRelationshipSearch()
  const { labels, remember } = useReferenceLabels(draft, fields, fetchItems)
  function apply(source = draft) {
    try {
      compileQuery(source, fields)
      onApply(source.trim())
    } catch {
      /* Keep invalid drafts local. */
    }
  }
  return (
    <section
      onFocusCapture={() => setRegionFocused(true)}
      onBlurCapture={event => {
        if (!event.currentTarget.contains(event.relatedTarget)) {
          setRegionFocused(false)
          // The editor handles its own blur after formatting. Date-picker controls
          // also belong to the bar, and can be the last element to lose focus.
          if (editor.current && !editor.current.dom.contains(event.target))
            apply(editor.current.state.doc.toString())
        }
      }}
      aria-label="Search and filters"
      style={{ color: tokenSchema.color.foreground.neutral }}
    >
      <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
        <div style={{ position: 'relative', flex: 1, minWidth: 0 }}>
          <CodeMirrorEditor
            value={draft}
            applyOnBlur
            importFilter={importFilter}
            fields={fields}
            labels={labels}
            editorRef={editor}
            search={fetchItems}
            onReference={remember}
            onChange={setDraft}
            onFocus={() => {}}
            onDateContext={next => {
              if (next && !dateContext && next.range && next.values[0]) {
                setDateTimezone(next.values[0].includes('[') ? 'local' : 'UTC')
              }
              setDateContext(next)
              if (!next) setDismissedDate('')
            }}
            onApply={apply}
            onEscape={() => {
              setDismissedDate(JSON.stringify(dateContext))
            }}
          />
          {dateContext && regionFocused && JSON.stringify(dateContext) !== dismissedDate && (
            <DateFilterPicker
              key={`${dateContext.from}:${dateContext.to}:${dateContext.values.join(':')}`}
              context={dateContext}
              timezone={dateTimezone}
              onTimezoneChange={setDateTimezone}
              onClose={() => {
                setDismissedDate(JSON.stringify(dateContext))
                editor.current?.focus()
              }}
              onChoose={(values, close = true) => dateContext.choose(values, close)}
            />
          )}
        </div>
      </div>
    </section>
  )
}
