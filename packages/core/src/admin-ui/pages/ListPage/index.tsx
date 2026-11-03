import isDeepEqual from 'fast-deep-equal'
import type { GraphQLFormattedError } from 'graphql/index.js'
import type { ParsedUrlQuery, ParsedUrlQueryInput } from 'querystring'
import { type Key, Fragment, useEffect, useMemo, useRef, useState } from 'react'
import { useEffectEvent } from 'react-aria/private/utils/useEffectEvent'

import { ActionBar, ActionBarContainer, Item } from '@keystar/ui/action-bar'
import { ActionButton } from '@keystar/ui/button'
import { Dialog, DialogContainer } from '@keystar/ui/dialog'
import { Icon } from '@keystar/ui/icon'
import { allIcons as KeystarIcons } from '@keystar/ui/icon/all'
import { chevronDownIcon } from '@keystar/ui/icon/icons/chevronDownIcon'
import { searchXIcon } from '@keystar/ui/icon/icons/searchXIcon'
import { textSelectIcon } from '@keystar/ui/icon/icons/textSelectIcon'
import { undo2Icon } from '@keystar/ui/icon/icons/undo2Icon'
import { Box, HStack, VStack } from '@keystar/ui/layout'
import { Menu, MenuTrigger } from '@keystar/ui/menu'
import { ProgressCircle } from '@keystar/ui/progress'
import { useNavigate, usePathname, useSearch } from '@keystar/ui/router'
import { Content } from '@keystar/ui/slots'
import { css, tokenSchema } from '@keystar/ui/style'
import {
  type SortDescriptor,
  Cell,
  Column,
  Row,
  TableBody,
  TableHeader,
  TableView,
} from '@keystar/ui/table'
import { toastQueue } from '@keystar/ui/toast'
import { Tooltip, TooltipTrigger } from '@keystar/ui/tooltip'
import { Heading, Text } from '@keystar/ui/typography'

import { TextLink } from '@keystar/ui/link'
import { Notice } from '@keystar/ui/notice'
import type { TypedDocumentNode } from '../../apollo.ts'
import { CombinedGraphQLErrors, gql, useMutation, useQuery } from '../../apollo.ts'
import { ActionDialog } from '../../components/ActionDialog.tsx'
import { CreateButtonLink } from '../../components/CreateButtonLink.tsx'
import { EmptyState } from '../../components/EmptyState.tsx'
import { GraphQLErrorNotice } from '../../components/GraphQLErrorNotice.tsx'
import { PageContainer } from '../../components/PageContainer.tsx'
import { useKeystone, useList } from '../../context.tsx'
import {
  deserializeItemToValue,
  getConditionalFilterFieldKeys,
  isActionAvailable,
  resolveActionMode,
  serializeItemForConditionalFilters,
} from '../../utils/index.ts'
import { getActionArguments } from '../../utils/actionData.ts'
import { pick } from '../../utils/pick.ts'
import type { ActionMeta, JSONValue, ListMeta } from '../../../types/index.ts'
import { FilterExpression } from './FilterExpression.tsx'
import { getExpressionFields } from './filter-expression/fields.ts'
import { compileQuery, querySource } from './filter-expression/query.ts'
import { filterToExpression, isFilterObject } from './filter-expression/json-filter.ts'
import { PaginationControls, snapValueToClosest } from './PaginationControls.tsx'

type ListPageProps = { listKey: string }
export type Filter = {
  field: string
  type: string
  value: JSONValue
}

function getSort(list: ListMeta, query: ParsedUrlQueryInput): SortDescriptor | null {
  const param = typeof query.sortBy === 'string' ? query.sortBy : null
  if (param === '') return null
  if (!param) {
    if (!list.initialSort) return null
    return {
      column: list.initialSort.field,
      direction: list.initialSort.direction === 'ASC' ? 'ascending' : 'descending',
    }
  }

  const fieldKey = param.startsWith('-') ? param.slice(1) : param
  const direction = param.startsWith('-') ? 'descending' : 'ascending'
  const field = list.fields[fieldKey]
  if (!field) return null
  if (!field.isOrderable) return null

  return {
    column: fieldKey,
    direction,
  }
}

function getCurrentPage(_: ListMeta, query: ParsedUrlQuery) {
  const currentPage = Number(query.page)
  if (Number.isNaN(currentPage) || currentPage < 1) return 1
  return currentPage
}

function getPageSize(list: ListMeta, query: ParsedUrlQuery) {
  const pageSize = Number(query.pageSize)
  if (Number.isNaN(pageSize) || pageSize < 1) return list.pageSize
  return snapValueToClosest(pageSize)
}

function getColumns(list: ListMeta, query: ParsedUrlQueryInput): string[] {
  const param_ = query.column
  const params = Array.isArray(param_) ? param_ : typeof param_ === 'string' ? [param_] : []
  if (!params.length) return list.initialColumns
  return params
}

function parseSearch(search: string): ParsedUrlQuery {
  const query: ParsedUrlQuery = {}
  for (const [key, value] of new URLSearchParams(search)) {
    const existing = query[key]
    query[key] =
      existing === undefined
        ? value
        : Array.isArray(existing)
          ? [...existing, value]
          : [existing, value]
  }
  return query
}

function stringifyQuery(query: ParsedUrlQueryInput) {
  const searchParams = new URLSearchParams()
  for (const [key, value] of Object.entries(query)) {
    if (Array.isArray(value)) {
      for (const item of value) {
        if (item != null) searchParams.append(key, String(item))
      }
    } else if (value != null) {
      searchParams.set(key, String(value))
    }
  }
  const search = searchParams.toString()
  return search ? `?${search}` : ''
}

type Selection = Set<string | number> | 'all'
export function ListPage({ listKey }: ListPageProps) {
  const localStorageListKey = `keystone.list.${listKey}.list.page.info`

  const list = useList(listKey)
  const { lists } = useKeystone()
  const expressionFields = useMemo(() => getExpressionFields(list, lists), [list, lists])
  const defaultQuery = useMemo(() => {
    if (!list.initialFilter) return ''
    if (!isFilterObject(list.initialFilter))
      throw new Error('Configured initial filters must be an object.')
    if (!Object.keys(list.initialFilter).length) return ''
    const expression = filterToExpression(list.initialFilter, expressionFields)
    if (!expression)
      throw new Error(
        `The configured initial filter for ${list.key} cannot be represented in the filter bar.`
      )
    return expression
  }, [list, expressionFields])
  const [filterExpression, setFilterExpression] = useState(defaultQuery)
  const expressionResult = useMemo(() => {
    try {
      return { where: compileQuery(filterExpression, expressionFields), valid: true }
    } catch {
      return { where: {}, valid: false }
    }
  }, [filterExpression, expressionFields])
  const navigate = useNavigate()
  const pathname = usePathname()
  const urlSearch = useSearch()
  const query = useMemo(() => parseSearch(urlSearch), [urlSearch])
  const replaceQuery = useEffectEvent((updatedQuery: ParsedUrlQueryInput) => {
    navigate(pathname + stringifyQuery(updatedQuery), { replace: true })
  })
  const [loaded, setLoaded] = useState(false)
  const lastPersisted = useRef('')
  const [sort, setSort] = useState<SortDescriptor | null>(() => getSort(list, {}))
  const [columns, setColumns] = useState<string[]>(list.initialColumns)
  const [currentPage, setCurrentPage] = useState<number>(1)
  const [pageSize, setPageSize] = useState<number>(list.pageSize)
  const [selectedItems, setSelectedItems] = useState<Selection>(() => new Set([]))
  const [activeAction, setActiveAction] = useState<Key | null>(null)
  const [actionResult, setActionResult] = useState<ActionErrorResult | null>(null)
  const dirty = useMemo(() => {
    const defaultSort = getSort(list, {})
    return (
      filterExpression !== defaultQuery ||
      !isDeepEqual(sort, defaultSort) ||
      !isDeepEqual(columns, list.initialColumns)
    )
  }, [filterExpression, defaultQuery, sort, columns, list.initialColumns])

  useEffect(() => {
    if (loaded) return
    let localStorageQuery
    try {
      localStorageQuery = JSON.parse(localStorage.getItem(localStorageListKey) ?? '{}')
    } catch {}

    setSort(getSort(list, { ...localStorageQuery, ...query }))
    setColumns(getColumns(list, { ...localStorageQuery, ...query }))
    const saved = { ...localStorageQuery, ...query }
    setFilterExpression(querySource(saved, defaultQuery))
    setCurrentPage(getCurrentPage(list, { ...localStorageQuery, ...query }))
    setPageSize(getPageSize(list, { ...localStorageQuery, ...query }))
    setLoaded(true)
  }, [list, defaultQuery, loaded, localStorageListKey, query])

  useEffect(() => {
    if (!loaded) return // TODO: stop this race condition properly
    const updatedQuery: ParsedUrlQueryInput = {
      ...(columns.length ? { column: columns } : {}),
      ...(sort ? { sortBy: sort.direction === 'ascending' ? sort.column : `-${sort.column}` } : {}),
      ...(currentPage > 1 ? { page: currentPage } : {}),
      ...(pageSize !== list.pageSize ? { pageSize } : {}),
      q: filterExpression,
    }

    const serialized = JSON.stringify(updatedQuery)
    const identity = localStorageListKey + serialized
    // Metadata refreshes and development hot reloads must not let an unchanged
    // older tab overwrite a query that was applied more recently in another tab.
    if (lastPersisted.current === identity) return
    lastPersisted.current = identity
    try {
      localStorage.setItem(localStorageListKey, serialized)
    } catch {
      // The URL remains usable when storage is blocked or full.
    }
    replaceQuery(updatedQuery)
  }, [columns, sort, currentPage, pageSize, filterExpression, list, loaded, localStorageListKey])

  const allowCreate = !(list.hideCreate ?? true)
  const isConstrained = Boolean(filterExpression)
  const readableFields = Object.values(list.fields).map(f => ({
    id: f.key,
    value: f.key,
    label: f.label,
    isDisabled: f.listView.fieldMode === 'read',
  }))
  const actionsAvailable = useMemo(
    () => list.actions.filter(x => isActionAvailable(x, x.listView)),
    [list.actions]
  )
  const actionConditionalFilterFieldKeys = useMemo(() => {
    const fieldKeys = new Set<string>()
    for (const action of actionsAvailable) {
      for (const fieldKey of getConditionalFilterFieldKeys(action.listView.actionMode)) {
        fieldKeys.add(fieldKey)
      }
    }
    return fieldKeys
  }, [actionsAvailable])
  const whereAnd = [
    list.hiddenFilter,
    ...(filterExpression ? [expressionResult.where] : []),
  ].filter(Boolean)
  const { data, error, refetch, loading } = useQuery(
    useMemo((): TypedDocumentNode<{
      items: Record<string, unknown>[] | null
      count: number | null
    }> => {
      const fieldKeys = new Set(columns) // only the shown columns

      // and any fields needed by the action filters
      for (const fieldKey of actionConditionalFilterFieldKeys) {
        fieldKeys.add(fieldKey)
      }
      for (const action of actionsAvailable) {
        for (const arg of action.graphql.arguments) {
          const itemField =
            arg.source && 'itemField' in arg.source ? arg.source.itemField : undefined
          if (!itemField) continue
          fieldKeys.add(itemField)
        }
      }

      const fieldsToQuery = [...fieldKeys]
        .filter(fieldKey => fieldKey !== 'id') // id is always included
        .map(fieldKey => list.fields[fieldKey]?.controller.graphqlSelection)
        .filter(Boolean)
        .join('\n')

      // TODO: less interpolation
      return gql`
        query (
          $where: ${list.graphql.names.whereInputName},
          $take: Int!,
          $skip: Int!,
          $orderBy: [${list.graphql.names.listOrderName}!]
        ) {
          items: ${list.graphql.names.listQueryName}(
            where: $where,
            take: $take,
            skip: $skip,
            orderBy: $orderBy
          ) {
            id
            ${fieldsToQuery}
          }
          count: ${list.graphql.names.listQueryCountName}(where: $where)
        }
      `
    }, [list, list.fields, columns, actionsAvailable, actionConditionalFilterFieldKeys]),
    {
      skip: !loaded || !expressionResult.valid,
      fetchPolicy: 'cache-and-network',
      errorPolicy: 'all',
      variables: {
        where: {
          ...(whereAnd.length ? { AND: whereAnd } : {}),
        },
        take: pageSize,
        skip: (currentPage - 1) * pageSize,
        orderBy: sort
          ? [
              {
                [sort.column]: sort.direction === 'ascending' ? 'asc' : 'desc',
              },
            ]
          : undefined,
      },
    }
  )

  useEffect(() => {
    if (typeof data?.count !== 'number') return

    const lastPage = Math.max(Math.ceil(data.count / pageSize), 1)
    if (currentPage > lastPage) {
      setCurrentPage(lastPage)
    }
  }, [data])

  const selectedItemIds = (
    selectedItems === 'all' ? (data?.items?.map(item => item.id) ?? []) : Array.from(selectedItems)
  ).map(String)
  const isEmpty = Boolean(data?.count === 0 && !isConstrained)
  const headers = columns
    .map(column => {
      const field = list.fields[column]
      if (!field) return
      return {
        id: field.key,
        label: field.label,
        allowsSorting: !isConstrained && !data?.items?.length ? false : field.isOrderable,
      }
    })
    .filter((x): x is NonNullable<typeof x> => Boolean(x))

  function resetToDefaults() {
    const defaultSort = getSort(list, {})
    setFilterExpression(defaultQuery)
    setCurrentPage(1)
    setColumns(list.initialColumns)
    setSort(defaultSort)
  }

  const actionsList = [
    ...actionsAvailable,
    ...(list.hideDelete
      ? []
      : [
          {
            key: 'delete',
            label: 'Delete',
            icon: 'trash2Icon',
            graphql: {
              arguments: [],
              names: {
                one: list.graphql.names.deleteMutationName,
                many: list.graphql.names.deleteManyMutationName,
              },
            },
            messages: {
              promptTitle: 'Delete {singular}?',
              promptTitleMany: 'Delete {count} {singular|plural}?',
              prompt: 'Are you sure you want to delete {singular}? This action cannot be undone.',
              promptMany:
                'Are you sure you want to delete {count} {singular|plural}? This action cannot be undone.',
              promptConfirmLabel: 'Yes, delete',
              promptConfirmLabelMany: 'Yes, delete',
              success: 'Deleted {singular}.',
              successMany: 'Deleted {countSuccess} {singular|plural}.',
              fail: 'Unable to delete {singular}.',
              failMany: 'Unable to delete {countFail} {singular|plural}.',
            },
            itemView: null as any, // unusud
            listView: { actionMode: list.hideDelete ? 'hidden' : 'enabled' },
          } as const,
        ]),
  ]
  const selectionMode = actionsList.length > 0 ? 'multiple' : 'none'
  const selectedRows = useMemo(
    () => data?.items?.filter(item => selectedItemIds.includes(String(item.id))) ?? [],
    [data?.items, selectedItemIds]
  )
  const actionConditionalFilterFields = useMemo(
    () => pick(list.fields, actionConditionalFilterFieldKeys),
    [actionConditionalFilterFieldKeys, list.fields]
  )
  const serializedSelectedRows = useMemo(
    () =>
      selectedRows.map(row => {
        const value = deserializeItemToValue(actionConditionalFilterFields, row)
        return serializeItemForConditionalFilters(actionConditionalFilterFields, value)
      }),
    [actionConditionalFilterFields, selectedRows]
  )
  const { actions, disabledKeys: disabledActionKeys } = useMemo(() => {
    const disabledKeys: string[] = []
    const actions: ActionMeta[] = []
    for (const action of actionsList) {
      let actionMode
      for (const serializedValue of serializedSelectedRows) {
        const mode = resolveActionMode(action.listView.actionMode, serializedValue)
        if (mode === 'hidden') {
          actionMode = 'hidden'
          break
        }
        if (mode === 'disabled') actionMode = 'disabled'
      }
      if (actionMode === 'hidden') continue
      if (actionMode === 'disabled') disabledKeys.push(action.key)
      actions.push(action)
    }
    return { actions, disabledKeys }
  }, [actionsList, serializedSelectedRows])

  return (
    <PageContainer
      header={<ListPageHeader listKey={listKey} showCreate={allowCreate} />}
      title={list.label}
    >
      <VStack flex gap="large" paddingY="xlarge" minHeight={0} minWidth={0}>
        <HStack gap="regular" alignItems="center">
          <div style={{ flex: 1, minWidth: 0 }}>
            <FilterExpression
              listKey={listKey}
              fields={expressionFields}
              value={filterExpression}
              onApply={expression => {
                setFilterExpression(expression)
                setCurrentPage(1)
                setSelectedItems(new Set())
              }}
            />
          </div>
          <MenuTrigger>
            <ActionButton isDisabled={isEmpty}>
              <Text>Columns</Text>
              <Icon src={chevronDownIcon} />
            </ActionButton>
            <Menu
              items={readableFields}
              disallowEmptySelection
              onSelectionChange={selection => {
                if (selection === 'all') {
                  setColumns(readableFields.map(field => field.id))
                } else {
                  setColumns(readableFields.filter(f => selection.has(f.id)).map(f => f.id))
                }
              }}
              selectionMode="multiple"
              selectedKeys={columns}
            >
              {item => <Item key={item.value}>{item.label}</Item>}
            </Menu>
          </MenuTrigger>
          {dirty ? (
            <TooltipTrigger>
              <ActionButton aria-label="reset" onPress={resetToDefaults} prominence="low">
                <Icon src={undo2Icon} />
              </ActionButton>
              <Tooltip>Reset to defaults</Tooltip>
            </TooltipTrigger>
          ) : null}
          <span
            aria-hidden={!loading}
            style={{
              display: 'inline-flex',
              flexShrink: 0,
              visibility: loading ? 'visible' : 'hidden',
            }}
          >
            <ProgressCircle aria-label="Loading…" size="small" isIndeterminate />
          </span>
        </HStack>

        <GraphQLErrorNotice errors={[error]} />

        <ActionBarContainer flex minHeight="scale.3000">
          <TableView
            aria-labelledby={LIST_PAGE_TITLE_ID}
            selectionMode={selectionMode}
            onSortChange={setSort}
            sortDescriptor={sort ?? undefined}
            density="spacious"
            overflowMode="truncate"
            onSelectionChange={setSelectedItems}
            selectedKeys={selectedItems}
            renderEmptyState={() =>
              loading ? (
                <ProgressCircle aria-label="Preparing items" isIndeterminate />
              ) : isConstrained ? (
                <EmptyState
                  icon={searchXIcon}
                  title="No results"
                  message="No items found. Try adjusting your search or filters."
                />
              ) : (
                <EmptyState
                  icon={textSelectIcon}
                  title="Empty list"
                  message="Add the first item to see it here."
                />
              )
            }
            flex
            UNSAFE_style={{
              opacity: loading && !!data ? 0.5 : undefined,
            }}
          >
            <TableHeader columns={headers}>
              {({ label, id, ...options }) => (
                <Column key={id} isRowHeader {...options}>
                  {label}
                </Column>
              )}
            </TableHeader>
            <TableBody items={data?.items ?? []}>
              {row => {
                return (
                  <Row href={`/${list.path}/${row?.id}`}>
                    {key => {
                      const field = list.fields[key]
                      const value = row[key]
                      const CellContent = field.views.Cell
                      return (
                        <Cell>
                          {CellContent ? (
                            <CellContent value={value} field={field.controller} item={row} />
                          ) : (
                            <Text>{value?.toString()}</Text>
                          )}
                        </Cell>
                      )
                    }}
                  </Row>
                )
              }}
            </TableBody>
          </TableView>

          <ActionBar
            selectedItemCount={selectedItemIds.length}
            onClearSelection={() => setSelectedItems(new Set())}
            UNSAFE_className={css({
              // TODO: update in @keystar/ui package
              // make `tokenSchema.size.shadow.regular` token "0 1px 4px"
              'div:has([data-focus-scope-start])': {
                backgroundColor: tokenSchema.color.background.canvas,
                border: `${tokenSchema.size.border.regular} solid ${tokenSchema.color.border.emphasis}`,
                borderRadius: tokenSchema.size.radius.regular,
                boxShadow: `0 1px 4px ${tokenSchema.color.shadow.regular}`,
              },
            })}
            disabledKeys={disabledActionKeys}
            onAction={setActiveAction}
          >
            {[
              ...(function* () {
                for (const action of actions) {
                  const iconComponent = action.icon ? KeystarIcons[action.icon] : null
                  yield (
                    <Item key={action.key} textValue={action.label}>
                      {iconComponent ? <Icon src={iconComponent} /> : null}
                      <Text>{action.label}</Text>
                    </Item>
                  )
                }
              })(),
            ]}
          </ActionBar>
        </ActionBarContainer>

        {!!data?.count && (
          <PaginationControls
            singular={list.singular}
            plural={list.plural}
            currentPage={currentPage}
            pageSize={pageSize}
            total={data.count}
            onChangePage={(page: number) => setCurrentPage(page)}
            onChangePageSize={(pageSize: number) => setPageSize(pageSize)}
            defaultPageSize={list.pageSize}
          />
        )}

        <DialogContainer
          onDismiss={() => {
            setActiveAction(null)
          }}
        >
          {actions
            .filter(action => action.key === activeAction)
            .map(action => {
              return (
                <ActionItemsDialog
                  itemIds={selectedItemIds}
                  items={data?.items ?? []}
                  action={action}
                  list={list}
                  onSuccess={remaining => {
                    refetch()
                    setSelectedItems(remaining)
                  }}
                  onErrors={setActionResult}
                />
              )
            })
            .pop()}
        </DialogContainer>
        <DialogContainer onDismiss={() => setActionResult(null)} isDismissable>
          {actionResult ? (
            <Dialog>
              <Heading>Error details for {actionResult.action.label} action</Heading>
              <Content>
                <VStack gap="large">
                  {[
                    ...(function* () {
                      const { action, errors: actionErrors } = actionResult
                      for (const [itemId, itemActionErrors] of Object.entries(actionErrors)) {
                        const item = data?.items?.find(i => i.id === itemId) ?? null
                        const itemLabel = (item?.[list.labelField] as string | null) ?? itemId
                        const href = `/${list.path}/${itemId}`

                        for (const error of itemActionErrors) {
                          yield (
                            <VStack key={itemId} gap="regular">
                              <Notice tone="critical">
                                <Content>
                                  <Text>
                                    You might try running the action again from{' '}
                                    <TextLink href={href}>
                                      the {list.singular.toLowerCase()}.
                                    </TextLink>
                                  </Text>
                                  <Box
                                    elementType="pre"
                                    backgroundColor="critical"
                                    borderRadius="regular"
                                    maxHeight="100%"
                                    overflow="auto"
                                  >
                                    <Text
                                      color="critical"
                                      UNSAFE_className={css({
                                        fontFamily: tokenSchema.typography.fontFamily.code,
                                      })}
                                    >
                                      {error.message}
                                    </Text>
                                  </Box>
                                </Content>
                                <div>
                                  <Heading>
                                    {replace(
                                      action.messages.fail,
                                      list,
                                      { ...action, itemLabel },
                                      false
                                    )}
                                  </Heading>
                                </div>
                              </Notice>
                            </VStack>
                          )
                        }
                      }
                    })(),
                  ]}
                </VStack>
              </Content>
            </Dialog>
          ) : null}
        </DialogContainer>
      </VStack>
    </PageContainer>
  )
}

const LIST_PAGE_TITLE_ID = 'keystone-list-page-title'

function ListPageHeader({ listKey, showCreate }: { listKey: string; showCreate?: boolean }) {
  const list = useList(listKey)
  return (
    <Fragment>
      <Heading id={LIST_PAGE_TITLE_ID} elementType="h1" size="small">
        {list.label}
      </Heading>
      {showCreate && (
        <CreateButtonLink
          list={list}
        >{`New ${list.singular.toLocaleLowerCase()}`}</CreateButtonLink>
      )}
    </Fragment>
  )
}

function replace(
  s: string,
  list: ListMeta,
  args: ActionMeta & {
    itemLabel?: string
    count?: number
    countFail?: number
    countSuccess?: number
  },
  many: boolean
) {
  s = s.replaceAll('{Label}', args.label)
  s = s.replaceAll('{label}', args.label.toLowerCase())
  if (s.includes('{singular|plural}'))
    s = s.replaceAll('{singular|plural}', many ? '{plural}' : '{singular}')
  if (s.includes('{Singular}')) s = s.replaceAll('{Singular}', list.singular)
  if (s.includes('{Plural}')) s = s.replaceAll('{Plural}', list.plural)
  if (s.includes('{singular}')) s = s.replaceAll('{singular}', list.singular.toLowerCase())
  if (s.includes('{plural}')) s = s.replaceAll('{plural}', list.plural.toLowerCase())
  if ('count' in args) s = s.replaceAll('{count}', String(args.count))
  if ('countFail' in args) s = s.replaceAll('{countFail}', String(args.countFail))
  if ('countSuccess' in args) s = s.replaceAll('{countSuccess}', String(args.countSuccess))
  if ('itemLabel' in args) s = s.replaceAll('{itemLabel}', args.itemLabel ?? '')
  return s
}

type ActionErrors = Record<string, GraphQLFormattedError[]>
type ActionErrorResult = {
  action: ActionMeta
  errors: ActionErrors
}

function ActionItemsDialog({
  list,
  itemIds,
  items,
  onSuccess,
  onErrors,
  action,
}: {
  list: ListMeta
  itemIds: string[]
  items: Record<string, unknown>[]
  onSuccess: (remaining: Set<string>) => void
  onErrors: (result: ActionErrorResult) => void
  action: ActionMeta
}) {
  const actionMutation =
    action.key === 'delete'
      ? gql`mutation($where: [${list.graphql.names.whereUniqueInputName}!]!) {
      results: ${action.graphql.names.many}(where: $where) {
        id
      }
    }`
      : gql`mutation($data: [${action.graphql.names.one[0].toUpperCase()}${action.graphql.names.one.slice(1)}Args!]!) {
      results: ${action.graphql.names.many}(data: $data) {
        id
      }
    }`
  const [actionOnItems] = useMutation<{ results?: ({ id: string } | null)[] }>(actionMutation, {
    errorPolicy: 'all',
  })
  const { messages: m } = action

  async function onTryAction(actionArgValue: Record<string, unknown>) {
    try {
      const { error } = await actionOnItems({
        variables:
          action.key === 'delete'
            ? { where: itemIds.map(id => ({ id })) }
            : {
                data: itemIds.flatMap(id => {
                  const row = items.find(item => String(item.id) === id)
                  if (!row) {
                    return []
                  }
                  const deserialized = deserializeItemToValue(list.fields, row)
                  const args = getActionArguments(list, action, deserialized, actionArgValue)
                  return { where: { id }, ...args }
                }),
              },
      })
      const failed = new Set<string>()
      const actionErrors: ActionErrors = {}
      let countFail = 0
      if (CombinedGraphQLErrors.is(error)) {
        countFail = error.errors.length
        for (const err of error.errors ?? []) {
          const i = err.path?.[1]
          if (typeof i !== 'number') continue
          const itemId = itemIds[i]

          failed.add(itemId)
          actionErrors[itemId] ??= []
          actionErrors[itemId].push(err)
        }
      }
      const countSuccess = itemIds.length - countFail

      if (countSuccess) {
        toastQueue.neutral(
          replace(
            m.successMany,
            list,
            {
              ...action,
              count: itemIds.length,
              countFail,
              countSuccess,
            },
            countSuccess > 1
          ),
          { timeout: 5000 }
        )
      }

      if (countFail) {
        toastQueue.critical(
          replace(
            m.failMany,
            list,
            {
              ...action,
              count: itemIds.length,
              countFail,
              countSuccess,
            },
            countFail > 1
          ),
          {
            actionLabel: 'Details',
            onAction: () => onErrors({ action, errors: actionErrors }),
            shouldCloseOnAction: true,
          }
        )
      }

      return onSuccess(failed)
    } catch (error) {
      console.error(error)
    }
  }

  return (
    <ActionDialog
      action={action}
      tone={action.key === 'delete' ? 'critical' : 'neutral'}
      title={replace(
        m.promptTitleMany,
        list,
        { ...action, count: itemIds.length },
        itemIds.length > 1
      )}
      prompt={replace(m.promptMany, list, { ...action, count: itemIds.length }, itemIds.length > 1)}
      confirmLabel={replace(
        m.promptConfirmLabelMany,
        list,
        { ...action, count: itemIds.length },
        itemIds.length > 1
      )}
      onConfirm={onTryAction}
    />
  )
}
