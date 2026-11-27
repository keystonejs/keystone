import { useEffect, useMemo, useRef, useState } from 'react'
import type { EditorView } from '@codemirror/view'

import { ActionButton } from '@keystar/ui/button'
import { FieldPrimitive } from '@keystar/ui/field'
import { Icon } from '@keystar/ui/icon'
import { xIcon } from '@keystar/ui/icon/icons/xIcon'
import { HStack, VStack } from '@keystar/ui/layout'
import { TextLink } from '@keystar/ui/link'
import { Text } from '@keystar/ui/typography'

import { gql, useQuery, type TypedDocumentNode } from '../../../../admin-ui/apollo.ts'
import { useKeystone } from '../../../../admin-ui/context.tsx'
import { CodeMirrorEditor } from '../../../../admin-ui/pages/ListPage/filter-expression/CodeMirrorEditor.tsx'
import { getExpressionFields } from '../../../../admin-ui/pages/ListPage/filter-expression/fields.ts'
import { compileQuery } from '../../../../admin-ui/pages/ListPage/filter-expression/query.ts'
import { useReferenceLabels } from '../../../../admin-ui/pages/ListPage/filter-expression/useReferenceLabels.ts'
import { useRelationshipSearch } from '../../../../admin-ui/pages/ListPage/filter-expression/useRelationshipSearch.ts'
import type { ListMeta, ListSortDescriptor } from '../../../../types/index.ts'
import type { RelationshipValue } from './types.ts'

// A relationship select whose input is a query of the related list, as in the
// list page's filter bar: words search, filters narrow, and the results are
// listed with the first highlighted. The chosen items are the field's value,
// never text in the query. With several to choose, results toggle like select
// values (checked when chosen): Enter adds or removes one, and its search words
// go while the filters stay, to narrow the next.
export function RelationshipSelect({
  autoFocus,
  description,
  filter,
  forceValidation,
  isReadOnly,
  isRequired,
  label,
  labelField,
  list,
  searchFields,
  sort,
  state,
}: {
  autoFocus?: boolean
  description?: string
  filter?: Record<string, any> | null
  forceValidation?: boolean
  isReadOnly?: boolean
  isRequired?: boolean
  label: string
  labelField: string
  list: ListMeta
  searchFields: string[]
  sort?: ListSortDescriptor<string> | null
  state:
    | { kind: 'many'; value: RelationshipValue[]; onChange(value: RelationshipValue[]): void }
    | {
        kind: 'one'
        value: RelationshipValue | null
        onChange(value: RelationshipValue | null): void
      }
}) {
  const { lists } = useKeystone()
  // Items are chosen from the results, never typed as ids, so ID isn't offered.
  const fields = useMemo(
    () =>
      getExpressionFields({ ...list, initialSearchFields: searchFields }, lists).filter(
        field => field.kind !== 'id'
      ),
    [list, searchFields, lists]
  )
  const [query, setQuery] = useState('')
  const editor = useRef<EditorView | null>(null)
  const { search: fetchItems } = useRelationshipSearch()
  const { labels, remember } = useReferenceLabels(query, fields, fetchItems)

  // The results follow the query once it compiles, keeping the last ones while
  // it doesn't (an unfinished filter).
  const [where, setWhere] = useState<Record<string, unknown>>({})
  useEffect(() => {
    const timeout = setTimeout(() => {
      try {
        setWhere(compileQuery(query, fields))
      } catch {}
    }, 200)
    return () => clearTimeout(timeout)
  }, [query, fields])

  const QUERY: TypedDocumentNode<
    { items: { id: string; label: string | null }[] | null },
    { where: Record<string, unknown>; take: number; orderBy?: Record<string, string> }
  > = useMemo(
    () => gql`
      query RelationshipSelect($where: ${list.graphql.names.whereInputName}!, $take: Int!, $orderBy: [${list.graphql.names.listOrderName}!]) {
        items: ${list.graphql.names.listQueryName}(where: $where, take: $take, orderBy: $orderBy) {
          id
          label: ${labelField}
        }
      }
    `,
    [list, labelField]
  )
  const { data, previousData } = useQuery(QUERY, {
    fetchPolicy: 'network-only',
    variables: {
      // The select filter limits what can be chosen here, without being typed.
      where: filter ? { AND: [where, filter] } : where,
      take: Math.min(list.pageSize, 10),
      orderBy: sort ? { [sort.field]: sort.direction.toLowerCase() } : undefined,
    },
  })
  const items = useMemo(
    () =>
      ((data ?? previousData)?.items ?? []).map(item => ({
        id: String(item.id),
        label: item.label || String(item.id),
      })),
    [data, previousData]
  )

  const chosen = state.kind === 'many' ? state.value : state.value ? [state.value] : []
  const selected = useMemo(() => chosen.map(item => String(item.id)), [chosen])
  const [touched, setTouched] = useState(false)
  const errorMessage =
    isRequired && !chosen.length && (touched || forceValidation)
      ? state.kind === 'many'
        ? `At least one ${list.singular} is required`
        : `A ${list.singular} is required`
      : undefined

  return (
    <FieldPrimitive
      label={label}
      description={description}
      isRequired={isRequired}
      errorMessage={errorMessage}
      labelElementType="span"
    >
      <VStack gap="regular" onBlur={() => setTouched(true)}>
        {state.kind === 'one' && state.value && (
          <HStack gap="regular" alignItems="center">
            {state.value.built ? (
              <Text>{state.value.label ?? state.value.id}</Text>
            ) : (
              <TextLink href={`/${list.path}/${state.value.id}`}>
                {state.value.label ?? state.value.id}
              </TextLink>
            )}
            {!isReadOnly && !isRequired && (
              <ActionButton
                prominence="low"
                aria-label={`Clear ${label}`}
                onPress={() => state.onChange(null)}
              >
                <Icon src={xIcon} />
              </ActionButton>
            )}
          </HStack>
        )}
        {!isReadOnly && (
          <CodeMirrorEditor
            value={query}
            autoFocus={autoFocus}
            inputLabel={label}
            inputPlaceholder={`Search ${list.plural.toLowerCase()}…`}
            fields={fields}
            labels={labels}
            editorRef={editor}
            search={fetchItems}
            importFilter={async () => undefined}
            onReference={remember}
            onChange={setQuery}
            onFocus={() => {}}
            onDateContext={() => {}}
            onApply={() => {}}
            onEscape={() => {}}
            picker={{
              items,
              selection: state.kind,
              selected,
              onPick(item) {
                const value = { id: item.id, label: item.label, built: false }
                if (state.kind === 'one') return state.onChange(value)
                state.onChange(
                  selected.includes(item.id)
                    ? state.value.filter(other => String(other.id) !== item.id)
                    : [...state.value, value]
                )
              },
            }}
          />
        )}
      </VStack>
    </FieldPrimitive>
  )
}
