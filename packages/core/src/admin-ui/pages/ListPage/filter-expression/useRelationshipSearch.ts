import { useCallback } from 'react'
import { useKeystone } from '../../../context.tsx'
import { gql, useApolloClient } from '../../../apollo.ts'
import { getExpressionFields } from './fields.ts'
import { compileQuery } from './query.ts'
import type { ExpressionField } from './types.ts'
import type { RelatedItem } from './CodeMirrorEditor.tsx'

export function useRelationshipSearch() {
  const { lists } = useKeystone()
  const client = useApolloClient()
  const relationshipFields = useCallback(
    (field: ExpressionField) => {
      const list = lists[field.relationship!.listKey]
      return getExpressionFields(
        {
          ...list,
          initialSearchFields: field.relationship?.searchFields ?? list.initialSearchFields,
        },
        lists
      )
    },
    [lists]
  )
  const search = useCallback(
    async (field: ExpressionField, query: string, ids?: string[]): Promise<RelatedItem[]> => {
      const metadata = field.relationship!
      const list = lists[metadata.listKey]
      const idType = (list.fields.id.fieldMeta as { type?: string } | null)?.type
      // Suggestions reach every related item: a relationship's select filter
      // limits what can be assigned on the edit page, not what can be found.
      const where: Record<string, unknown> = ids
        ? { id: { in: idType === 'Int' ? ids.map(Number) : ids } }
        : compileQuery(query, relationshipFields(field))
      const result = await client.query<{ items: { id: string; label: string | null }[] | null }>({
        query: gql`query FilterRelationship($where: ${list.graphql.names.whereInputName}!, $take: Int!, $orderBy: [${list.graphql.names.listOrderName}!]) {
        items: ${list.graphql.names.listQueryName}(where: $where, take: $take, orderBy: $orderBy) { id label: ${metadata.labelField ?? list.labelField} }
      }`,
        variables: {
          where,
          take: Math.min(list.pageSize, 10),
          orderBy: metadata.sort
            ? [{ [metadata.sort.field]: metadata.sort.direction.toLowerCase() }]
            : undefined,
        },
        fetchPolicy: 'network-only',
      })
      return (result.data?.items ?? []).map(item => ({
        id: String(item.id),
        label: item.label ?? String(item.id),
      }))
    },
    [client, lists, relationshipFields]
  )
  return { search, relationshipFields }
}
