import type {
  BaseFieldTypeInfo,
  BaseItem,
  BaseListTypeInfo,
  ConditionalFilter,
  ConditionalFilterCase,
  KeystoneConfig,
  KeystoneContext,
  ListSortDescriptor,
  MaybeBooleanItemFunctionWithFilter,
  MaybeItemActionFunctionWithFilter,
  MaybeItemFieldFunction,
  MaybeItemFieldFunctionWithFilter,
  MaybePromise,
  MaybeSessionFunction,
} from '../types/index.ts'
import type { ActionMeta, FieldMeta, ListMeta } from '../types/admin-meta.ts'
import type { GraphQLNames, JSONValue } from '../types/utils.ts'
import type { InitialisedList } from './core/initialise-lists.ts'
import { addCallbackFields, addItemField } from './core/queries/select.ts'
import { toHex } from './encoding.ts'

const textEncoder = new TextEncoder()

type EmptyResolver<Return> = (args: {}, context: KeystoneContext) => MaybePromise<Return>

type FieldMetaSource_ = {
  listKey: string
  fieldKey: string
  label: EmptyResolver<string>
  description: EmptyResolver<string>
  views: Promise<string>
  customViews: Promise<string> | null
  isOrderable: EmptyResolver<boolean>
  isFilterable: EmptyResolver<boolean>

  createView: {
    fieldMode: EmptyResolver<ConditionalFilter<'edit' | 'hidden', 'hidden', BaseListTypeInfo>>
    isRequired: EmptyResolver<ConditionalFilterCase<BaseListTypeInfo>>
  }
  itemView: {
    fieldMode: MaybeItemFieldFunctionWithFilter<
      'edit' | 'read' | 'hidden',
      'read' | 'hidden',
      BaseListTypeInfo,
      BaseFieldTypeInfo
    >
    fieldPosition: MaybeItemFieldFunction<'form' | 'sidebar', BaseListTypeInfo, BaseFieldTypeInfo>
    isRequired: MaybeBooleanItemFunctionWithFilter<BaseListTypeInfo, BaseFieldTypeInfo>
  }
  listView: {
    fieldMode: EmptyResolver<'read' | 'hidden'>
  }
  item: BaseItem | null
  itemField: BaseItem[string] | null
}
export type FieldMetaSource = FieldMetaSource_ &
  Omit<FieldMeta, keyof FieldMetaSource_ | 'controller' | 'views'>

type ActionMetaSource_ = {
  listKey: string
  itemView: Omit<ActionMeta['itemView'], 'actionMode'> & {
    actionMode: MaybeItemActionFunctionWithFilter<
      'enabled' | 'disabled' | 'hidden',
      'disabled' | 'hidden',
      BaseListTypeInfo
    >
  }
  listView: {
    actionMode: EmptyResolver<
      ConditionalFilter<'enabled' | 'disabled' | 'hidden', 'disabled' | 'hidden', BaseListTypeInfo>
    >
  }
  item: BaseItem | null
}
export type ActionMetaSource = ActionMetaSource_ & Omit<ActionMeta, keyof ActionMetaSource_>

type ListMetaSource_ = {
  label: EmptyResolver<string>
  singular: EmptyResolver<string>
  plural: EmptyResolver<string>
  itemSelection: Record<string, true> | undefined
  fields: FieldMetaSource[]
  fieldsByKey: Record<string, FieldMetaSource>
  groups: {
    label: EmptyResolver<string>
    description: EmptyResolver<string>
    fields: FieldMetaSource[]
  }[]
  actions: ActionMetaSource[]
  graphql: { names: GraphQLNames }
  pageSize: number
  initialColumns: string[]
  initialFilter: EmptyResolver<JSONValue>
  hiddenFilter: EmptyResolver<JSONValue | null | undefined>
  initialSearchFields: string[]
  initialSort: ListSortDescriptor<string> | null
  isSingleton: boolean

  hideNavigation: EmptyResolver<boolean>
  hideCreate: EmptyResolver<boolean>
  hideDelete: EmptyResolver<boolean>
  item: BaseItem | null
}
export type ListMetaSource = ListMetaSource_ & Omit<ListMeta, keyof ListMetaSource_>

export type AdminMetaSource = {
  lists: ListMetaSource[]
  listsByKey: Record<string, ListMetaSource>
  views: Map<string, Promise<string>>
  isAccessAllowed: (context: KeystoneContext) => MaybePromise<boolean>
}

export function createAdminMeta(
  config: KeystoneConfig,
  initialisedLists: Record<string, InitialisedList>
) {
  const { lists } = config
  const adminMetaRoot: AdminMetaSource = {
    listsByKey: {},
    lists: [],
    views: new Map(),
    isAccessAllowed: config.ui?.isAccessAllowed,
  }

  const omittedLists: string[] = []

  for (const [listKey, list] of Object.entries(initialisedLists)) {
    const listConfig = lists[listKey]

    // TODO: is this reasonable?
    if (!list.graphql.isEnabled.query.one && !list.graphql.isEnabled.query.many) {
      omittedLists.push(listKey)
      continue
    }

    let initialColumns: string[]
    if (listConfig.ui?.listView?.initialColumns) {
      // if they've asked for a particular thing, give them that thing
      initialColumns = listConfig.ui.listView.initialColumns as string[]
    } else {
      // otherwise, we'll start with the labelfield on the left and then add
      // 2 more fields to the right of that. We don't include the 'id' field
      // unless it happened to be the labelField
      initialColumns = [
        list.ui.labelField,
        ...Object.keys(list.fields)
          .filter(fieldKey => list.fields[fieldKey].graphql.isEnabled.read)
          .filter(fieldKey => fieldKey !== list.ui.labelField)
          .filter(fieldKey => fieldKey !== 'id'),
      ].slice(0, 3)
    }

    let initialSearchFields = listConfig.ui?.searchFields?.concat()
    if (!initialSearchFields) {
      initialSearchFields = [...list.ui.triviallySearchableFields]
    }

    const maximumPageSize = Math.min(
      listConfig.ui?.listView?.pageSize ?? 50,
      (list.graphql.types.findManyArgs.take.defaultValue ?? Infinity) as number
    )

    adminMetaRoot.listsByKey[listKey] = {
      key: listKey,
      path: list.ui.labels.path,

      label: normalizeMaybeSessionFunction(list.ui.labels.label),
      singular: normalizeMaybeSessionFunction(list.ui.labels.singular),
      plural: normalizeMaybeSessionFunction(list.ui.labels.plural),

      labelField: list.ui.labelField,
      fields: [],
      fieldsByKey: {},
      itemSelection: undefined,
      groups: [],
      actions: [],

      graphql: {
        names: list.graphql.names,
      },

      pageSize: maximumPageSize,
      initialColumns,
      initialSearchFields,
      initialSort:
        (listConfig.ui?.listView?.initialSort as ListSortDescriptor<string> | undefined) ?? null,
      initialFilter: normalizeMaybeSessionFunction(listConfig.ui?.listView?.initialFilter ?? {}),
      hiddenFilter: normalizeMaybeSessionFunction(listConfig.ui?.listView?.hiddenFilter ?? null),
      isSingleton: list.isSingleton,

      hideNavigation: normalizeMaybeSessionFunction(listConfig.ui?.hideNavigation ?? false),
      hideCreate: normalizeMaybeSessionFunction(
        listConfig.ui?.hideCreate ?? !list.graphql.isEnabled.create
      ),
      hideDelete: normalizeMaybeSessionFunction(
        listConfig.ui?.hideDelete ?? !list.graphql.isEnabled.delete
      ),

      item: null, // part of resolver
    } satisfies ListMetaSource

    adminMetaRoot.lists.push(adminMetaRoot.listsByKey[listKey])
  }

  function getViewHash(view: string) {
    const existing = adminMetaRoot.views.get(view)
    if (existing !== undefined) return existing
    const hash = crypto.subtle
      .digest('SHA-256', textEncoder.encode(view))
      .then(digest => toHex(new Uint8Array(digest)))
    adminMetaRoot.views.set(view, hash)
    return hash
  }

  for (const [listKey, list] of Object.entries(initialisedLists)) {
    if (omittedLists.includes(listKey)) continue

    const listMeta = adminMetaRoot.listsByKey[listKey]

    function getFieldMeta(fieldKey: string, field: InitialisedList['fields'][string]) {
      assertValidView(
        field.views,
        `The \`views\` on the implementation of the field type at lists.${listKey}.fields.${fieldKey}`
      )

      const isNonNull = (['read', 'create', 'update'] as const).filter(
        operation => field.graphql.isNonNull[operation]
      )
      return {
        // FieldMeta
        key: fieldKey,
        label: normalizeMaybeSessionFunction(field.ui.label),
        description: normalizeMaybeSessionFunction(field.ui.description),
        fieldMeta: null,
        views: getViewHash(field.views),
        customViews:
          field.ui.views === null
            ? null
            : (assertValidView(field.ui.views, `lists.${listKey}.fields.${fieldKey}.ui.views`),
              getViewHash(field.ui.views)),
        search: list.ui.searchableFields.get(fieldKey) ?? null,

        // FieldMetaSource_
        listKey: listKey,
        fieldKey: fieldKey,
        isFilterable:
          field.input?.where && field.graphql.isEnabled.filter
            ? (_, context) =>
                context.__internal.sudo
                  ? true
                  : field.access.read.filter({
                      context,
                      session: context.session,
                      listKey: list.listKey,
                      operation: 'read',
                      kind: 'filter',
                      fieldKey,
                    })
            : () => false,

        isOrderable:
          field.input?.orderBy && field.graphql.isEnabled.order
            ? (_, context) =>
                context.__internal.sudo
                  ? true
                  : field.access.read.order({
                      context,
                      session: context.session,
                      listKey: list.listKey,
                      operation: 'read',
                      kind: 'order',
                      fieldKey,
                    })
            : () => false,

        isNonNull,
        createView: {
          fieldMode: normalizeMaybeSessionFunction(field.ui.createView.fieldMode),
          isRequired: normalizeMaybeSessionFunction(field.ui.createView.isRequired ?? false),
        },
        itemView: {
          fieldMode: field.ui.itemView.fieldMode,
          fieldPosition: field.ui.itemView.fieldPosition,
          isRequired: field.ui.itemView.isRequired,
        },
        listView: {
          fieldMode: normalizeMaybeSessionFunction(field.ui.listView.fieldMode),
        },

        item: null, // part of resolver
        itemField: null, // part of resolver
      } satisfies FieldMetaSource
    }

    // populate .fields
    for (const [fieldKey, field] of Object.entries(list.fields)) {
      // if the field is a relationship field and is related to an omitted list, skip.
      if (field.dbField.kind === 'relation' && omittedLists.includes(field.dbField.list)) continue
      if (Object.values(field.graphql.isEnabled).every(x => x === false)) continue
      const fieldMeta = getFieldMeta(fieldKey, field)

      listMeta.fields.push(fieldMeta)
      listMeta.fieldsByKey[fieldKey] = fieldMeta
    }

    // populate .actions
    for (const action of list.actions) {
      if (!action.graphql.isEnabled.one && !action.graphql.isEnabled.many) continue
      listMeta.actions.push({
        // ActionMeta
        key: action.actionKey,
        label: action.ui.label,
        icon: action.ui.icon,
        messages: {
          ...action.ui.messages,
        },
        graphql: {
          arguments: action.graphql.arguments.map(arg => ({
            name: arg.name,
            type: arg.type,
            source: (() => {
              const field = arg.source && 'field' in arg.source ? arg.source.field : undefined
              if (!field) return arg.source
              return {
                field: {
                  ...getFieldMeta(arg.name, field),
                  createView: {
                    fieldMode: 'edit' as const,
                    isRequired:
                      typeof field.ui.createView.isRequired === 'boolean'
                        ? field.ui.createView.isRequired
                        : false,
                  },
                },
              }
            })(),
          })),
          names: {
            ...action.graphql.names,
            many: action.graphql.isEnabled.many ? action.graphql.names.many : null,
          },
        },

        // ActionMetaSource_
        listKey,
        itemView: {
          ...action.ui.itemView,
        },
        listView: {
          actionMode: normalizeMaybeSessionFunction(action.ui.listView.actionMode),
        },
        item: null, // part of resolver
      })
    }

    // populate .groups
    for (const group of list.groups) {
      listMeta.groups.push({
        label: normalizeMaybeSessionFunction(group.label),
        description: normalizeMaybeSessionFunction(group.description),
        fields: group.fields.map(
          fieldKey => adminMetaRoot.listsByKey[listKey].fieldsByKey[fieldKey]
        ),
      })
    }

    const selection: Record<string, true> = { id: true }
    const missing: string[] = []
    for (const field of listMeta.fields) {
      let hasCallback = false
      for (const key of ['fieldMode', 'fieldPosition', 'isRequired'] as const) {
        const callback = field.itemView[key]
        if (typeof callback !== 'function') continue
        hasCallback = true
        if (!addCallbackFields(selection, callback, list))
          missing.push(`fields.${field.key}.ui.itemView.${key}`)
      }
      if (hasCallback && !addItemField(selection, field.key, list)) {
        missing.push(`fields.${field.key}.itemField`)
      }
    }
    for (const action of listMeta.actions) {
      const callback = action.itemView.actionMode
      if (typeof callback === 'function' && !addCallbackFields(selection, callback, list)) {
        missing.push(`actions.${action.key}.ui.itemView.actionMode`)
      }
    }
    if (missing.length && list.prisma.requireItemSelection) {
      throw new Error(
        `${listKey}: db.requireItemSelection needs declared item selections for ${missing.join(', ')}`
      )
    }
    listMeta.itemSelection = missing.length ? undefined : selection
  }

  // we do this seperately to the above so that fields can check other fields to validate their config or etc.
  // (ofc they won't necessarily be able to see other field's fieldMeta)
  for (const [key, list] of Object.entries(initialisedLists)) {
    if (!list.graphql.isEnabled.query.one && !list.graphql.isEnabled.query.many) continue
    for (const fieldMetaSource of adminMetaRoot.listsByKey[key].fields) {
      // if the field is a relationship field and is related to an omitted list, skip.
      const dbField = list.fields[fieldMetaSource.fieldKey].dbField
      if (dbField.kind === 'relation' && omittedLists.includes(dbField.list)) continue

      currentAdminMeta = adminMetaRoot
      try {
        fieldMetaSource.fieldMeta = list.fields[fieldMetaSource.fieldKey].getAdminMeta?.() ?? null
      } finally {
        currentAdminMeta = undefined
      }
    }
    for (const actionMetaSource of adminMetaRoot.listsByKey[key].actions) {
      for (const arg of actionMetaSource.graphql.arguments) {
        if (!arg.source || !('field' in arg.source)) continue

        const action = list.actions.find(action => action.actionKey === actionMetaSource.key)
        const initialisedArg = action?.graphql.arguments.find(
          initialisedArg =>
            initialisedArg.name === arg.name &&
            initialisedArg.source &&
            'field' in initialisedArg.source
        )
        const field =
          initialisedArg?.source && 'field' in initialisedArg.source
            ? initialisedArg.source.field
            : undefined
        if (!field) continue

        currentAdminMeta = adminMetaRoot
        try {
          arg.source.field.fieldMeta = field.getAdminMeta?.() ?? null
        } finally {
          currentAdminMeta = undefined
        }
      }
    }
  }

  return adminMetaRoot
}

let currentAdminMeta: undefined | AdminMetaSource

export function getAdminMetaForRelationshipField() {
  if (currentAdminMeta) return currentAdminMeta
  throw new Error('unexpected call to getAdminMetaInRelationshipField')
}

function assertValidView(view: string, location: string) {
  if (view.includes('\\')) {
    throw new Error(
      `${location} contains a backslash, which is invalid. You need to use a module path that is resolved from where 'keystone start' is run (see https://github.com/keystonejs/keystone/pull/7805)`
    )
  }

  if (view.startsWith('/') || /^[A-Za-z]:\//.test(view)) {
    throw new Error(
      `${location} is an absolute path, which is invalid. You need to use a module path that is resolved from where 'keystone start' is run (see https://github.com/keystonejs/keystone/pull/7805)`
    )
  }
}

function normalizeMaybeSessionFunction<
  Return extends string | boolean | object | null | number | undefined,
>(input: MaybeSessionFunction<Return, BaseListTypeInfo>): EmptyResolver<Return> {
  if (typeof input !== 'function') return () => input
  return (_, context) => input({ context, session: context.session })
}
