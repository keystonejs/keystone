import { assertInputObjectType } from 'graphql/index.js'

import { allowAll } from '../../access.ts'
import type {
  ActionAccessControlFunction,
  BaseItem,
  BaseListTypeInfo,
  CreateListItemAccessControl,
  DeleteListItemAccessControl,
  FieldAccessControl,
  FieldAccessControlFunction,
  FieldCreateItemAccessArgs,
  FieldFilterItemAccessArgs,
  FieldOrderItemAccessArgs,
  FieldReadItemAccessArgs,
  FieldUpdateItemAccessArgs,
  KeystoneContext,
  ListAccessControl as ListAccessControlPre,
  ListFilterAccessControl,
  ListOperationAccessControl,
  ListQueryAccessControl,
  ListQueryFilterAccessControl,
  QueryOperationKind,
  UpdateListItemAccessControl,
} from '../../types/index.ts'
import type { PrismaFilter } from '../../types/prisma.ts'
import { coerceAndValidateForGraphQLInput } from '../coerceAndValidateForGraphQLInput.ts'
import {
  accessDeniedError,
  accessReturnError,
  extensionError,
  formatKeys,
} from './graphql-errors.ts'
import type { InitialisedAction, InitialisedList } from './initialise-lists.ts'
import {
  type GetRelationshipFilterAccess,
  type InputFilter,
  type RelationshipFilterAccess,
  type UniqueInputFilter,
  resolveAccessFilterWhereInput,
} from './where-inputs.ts'

export function cannotForItem(operation: string, list: InitialisedList) {
  if (operation === 'create')
    return `You cannot ${operation} that ${list.graphql.names.outputTypeName}`
  return `You cannot ${operation} that ${list.graphql.names.outputTypeName} - it may not exist`
}

export function cannotActionForItem(action: InitialisedAction, list: InitialisedList) {
  return `You cannot execute action "${action.actionKey}" for that ${list.graphql.names.outputTypeName}`
}

export function cannotForItemFields(
  operation: string,
  list: InitialisedList,
  fieldsDenied: string[]
) {
  return `You cannot ${operation} that ${list.graphql.names.outputTypeName} - you cannot ${operation} the fields ${formatKeys(fieldsDenied)}`
}

export function getReadFieldAccess(
  item: BaseItem,
  list: InitialisedList,
  fieldKey: string,
  context: KeystoneContext
): boolean | Promise<boolean> {
  if (context.__internal.sudo) return true
  const access = list.fields[fieldKey].access.read.item

  const { listKey } = list
  let result
  let pending: Promise<boolean> | undefined
  try {
    result = access({
      operation: 'read',
      kind: 'item',
      session: context.session,
      listKey,
      fieldKey,
      context,
      item,
    })
    if (typeof result !== 'boolean' && result && typeof result.then === 'function') {
      pending = Promise.resolve(result)
    }
  } catch (error: any) {
    throw extensionError('Access control', [
      { error, tag: `${listKey}.${fieldKey}.access.read.item` },
    ])
  }

  if (pending) {
    return pending.then(
      result => validateFieldReadAccess(result, listKey, fieldKey),
      error => {
        throw extensionError('Access control', [
          { error, tag: `${listKey}.${fieldKey}.access.read.item` },
        ])
      }
    )
  }
  return validateFieldReadAccess(result, listKey, fieldKey)
}

function validateFieldReadAccess(result: unknown, listKey: string, fieldKey: string): boolean {
  if (typeof result !== 'boolean') {
    throw accessReturnError([
      { tag: `${listKey}.${fieldKey}.access.read.item`, returned: typeof result },
    ])
  }

  return result
}

export function getCreateOperationAccess(list: InitialisedList, context: KeystoneContext) {
  return getOperationAccess(list, context, 'create')
}

export async function getMutationOperationAndFilterAccess(
  list: InitialisedList,
  context: KeystoneContext,
  operation: 'update' | 'delete'
): Promise<boolean | PrismaFilter> {
  const operationAccess = await getOperationAccess(list, context, operation)
  return operationAccess ? getAccessFilters(list, context, operation) : false
}

async function getOperationAccess(
  list: InitialisedList,
  context: KeystoneContext,
  operation: 'create' | 'update' | 'delete'
) {
  if (context.__internal.sudo) return true

  const { listKey } = list
  let result
  try {
    if (operation === 'create') {
      result = await list.access.operation.create({
        operation,
        session: context.session,
        listKey,
        context,
      })
    } else if (operation === 'update') {
      result = await list.access.operation.update({
        operation,
        session: context.session,
        listKey,
        context,
      })
    } else if (operation === 'delete') {
      result = await list.access.operation.delete({
        operation,
        session: context.session,
        listKey,
        context,
      })
    }
  } catch (error: any) {
    throw extensionError('Access control', [
      { error, tag: `${listKey}.access.operation.${operation}` },
    ])
  }

  if (typeof result !== 'boolean') {
    throw accessReturnError([
      { tag: `${listKey}.access.operation.${operation}`, returned: typeof result },
    ])
  }

  return result
}

export async function getQueryOperationAndFilterAccess<Kind extends QueryOperationKind>(
  list: InitialisedList,
  context: KeystoneContext,
  kind: Kind
): Promise<boolean | PrismaFilter> {
  if (context.__internal.sudo) return true

  const { listKey } = list
  let result
  try {
    const args = {
      operation: 'query' as const,
      session: context.session,
      listKey,
      context,
    }
    result = await list.access.operation.query[kind]({ ...args, kind })
  } catch (error: any) {
    throw extensionError('Access control', [
      { error, tag: `${listKey}.access.operation.query.${kind}` },
    ])
  }

  if (typeof result !== 'boolean') {
    throw accessReturnError([
      { tag: `${listKey}.access.operation.query.${kind}`, returned: typeof result },
    ])
  }

  return result ? getAccessFilters(list, context, 'query', kind) : false
}

// Returns relationship filter access for resolving a single filter, which uses the same query
// kind throughout. Results are cached by list key, so a related list's access functions run
// once rather than once per occurrence in the filter.
export function relationshipFilterAccess(
  context: KeystoneContext,
  kind: QueryOperationKind
): GetRelationshipFilterAccess {
  const cache = new Map<string, Promise<RelationshipFilterAccess>>()
  return list => {
    let access = cache.get(list.listKey)
    if (!access) {
      access = getQueryOperationAndFilterAccess(list, context, kind).then(access =>
        access === false ? { id: { in: [] } } : access
      )
      cache.set(list.listKey, access)
    }
    return access
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object') return false
  const prototype = Object.getPrototypeOf(value)
  return prototype === Object.prototype || prototype === null
}

function hasUndefined(value: unknown): boolean {
  if (value === undefined) return true
  if (Array.isArray(value)) return value.some(hasUndefined)
  if (isPlainObject(value)) return Object.values(value).some(hasUndefined)
  return false
}

// GraphQL input coercion drops undefined object fields. For id filters this would make
// an access filter such as { id: { in: undefined } } equivalent to { id: {} }, which
// matches every item. Replace undefined id operands with null so the id filter resolver
// treats them as unsatisfiable.
function normalizeUndefinedIdFilters(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(normalizeUndefinedIdFilters)
  if (!isPlainObject(value)) return value

  return Object.fromEntries(
    Object.entries(value).map(([key, fieldValue]) => [
      key,
      key === 'id' && hasUndefined(fieldValue) ? null : normalizeUndefinedIdFilters(fieldValue),
    ])
  )
}

async function getAccessFilters<Kind extends QueryOperationKind>(
  list: InitialisedList,
  context: KeystoneContext,
  ...[operation, kind]: ['query', Kind] | ['update' | 'delete']
): Promise<boolean | PrismaFilter> {
  if (context.__internal.sudo) return true

  let input: InputFilter
  try {
    let filters
    if (operation === 'query') {
      const args = {
        operation,
        session: context.session,
        listKey: list.listKey,
        context,
      }
      filters = await list.access.filter.query[kind]({ ...args, kind })
    } else if (operation === 'update') {
      filters = await list.access.filter.update({
        operation,
        session: context.session,
        listKey: list.listKey,
        context,
      })
    } else if (operation === 'delete') {
      filters = await list.access.filter.delete({
        operation,
        session: context.session,
        listKey: list.listKey,
        context,
      })
    }

    if (typeof filters === 'boolean') return filters
    if (!filters) return false // shouldn't happen, but, Typescript

    const schema = context.sudo().graphql.schema
    const whereInput = assertInputObjectType(schema.getType(list.graphql.names.whereInputName))
    const result = coerceAndValidateForGraphQLInput(
      schema,
      whereInput,
      normalizeUndefinedIdFilters(filters)
    )
    if (result.kind !== 'valid') throw result.error
    input = result.value
  } catch (error: any) {
    throw extensionError('Access control', [
      { error, tag: `${list.listKey}.access.filter.${operation}${kind ? `.${kind}` : ''}` },
    ])
  }

  return resolveAccessFilterWhereInput(input, list, context)
}

export async function enforceListLevelAccessControl(
  context: KeystoneContext,
  operation: 'create' | 'update' | 'delete',
  list: InitialisedList,
  inputData: Record<string, unknown>,
  item: BaseItem | undefined
) {
  if (context.__internal.sudo) return

  let accepted: unknown // should be boolean, but dont trust, it might accidentally be a filter
  try {
    // apply access.item.* controls
    if (operation === 'create') {
      const itemAccessControl = list.access.item[operation]
      accepted = await itemAccessControl({
        operation,
        session: context.session,
        listKey: list.listKey,
        context,
        inputData,
      })
    } else if (operation === 'update' && item !== undefined) {
      const itemAccessControl = list.access.item[operation]
      accepted = await itemAccessControl({
        operation,
        session: context.session,
        listKey: list.listKey,
        context,
        item,
        inputData,
      })
    } else if (operation === 'delete' && item !== undefined) {
      const itemAccessControl = list.access.item[operation]
      accepted = await itemAccessControl({
        operation,
        session: context.session,
        listKey: list.listKey,
        context,
        item,
      })
    }
  } catch (error: any) {
    throw extensionError('Access control', [
      { error, tag: `${list.listKey}.access.item.${operation}` },
    ])
  }

  // short circuit the safe path
  if (accepted === true) return

  if (typeof accepted !== 'boolean') {
    throw accessReturnError([
      {
        tag: `${list.listKey}.access.item.${operation}`,
        returned: typeof accepted,
      },
    ])
  }

  throw accessDeniedError(cannotForItem(operation, list))
}

export async function enforceFieldLevelAccessControl(
  context: KeystoneContext,
  operation: 'create' | 'update',
  list: InitialisedList,
  inputData: Record<string, unknown>,
  item: BaseItem | undefined
) {
  if (context.__internal.sudo) return

  const nonBooleans: { tag: string; returned: string }[] = []
  const fieldsDenied: string[] = []
  const accessErrors: { error: Error; tag: string }[] = []

  await Promise.allSettled(
    Object.keys(inputData).map(async fieldKey => {
      let accepted: unknown // should be boolean, but dont trust
      try {
        // apply fields.[fieldKey].access.* controls
        if (operation === 'create') {
          const fieldAccessControl = list.fields[fieldKey].access[operation]
          accepted = await fieldAccessControl({
            operation,
            session: context.session,
            listKey: list.listKey,
            fieldKey,
            context,
            inputData: inputData as any, // FIXME
          })
        } else if (operation === 'update' && item !== undefined) {
          const fieldAccessControl = list.fields[fieldKey].access[operation]
          accepted = await fieldAccessControl({
            operation,
            session: context.session,
            listKey: list.listKey,
            fieldKey,
            context,
            item,
            inputData,
          })
        }
      } catch (error: any) {
        accessErrors.push({ error, tag: `${list.listKey}.${fieldKey}.access.${operation}` })
        return
      }

      // short circuit the safe path
      if (accepted === true) return
      fieldsDenied.push(fieldKey)

      // wrong type?
      if (typeof accepted !== 'boolean') {
        nonBooleans.push({
          tag: `${list.listKey}.${fieldKey}.access.${operation}`,
          returned: typeof accepted,
        })
      }
    })
  )

  if (nonBooleans.length) {
    throw accessReturnError(nonBooleans)
  }

  if (accessErrors.length) {
    throw extensionError('Access control', accessErrors)
  }

  if (fieldsDenied.length) {
    throw accessDeniedError(cannotForItemFields(operation, list, fieldsDenied))
  }
}

export async function checkFilterOrderAccess<Kind extends 'filter' | 'order'>(
  fields: ReadonlyMap<InitialisedList, Iterable<string>>,
  context: KeystoneContext,
  kind: Kind
) {
  if (context.__internal.sudo) return

  const accessErrors: { error: Error; tag: string }[] = []

  for (const [list, fieldKeys] of fields) {
    for (const fieldKey of fieldKeys) {
      const field = list.fields[fieldKey]
      let accepted: unknown

      try {
        const args = {
          context,
          session: context.session,
          listKey: list.listKey,
          operation: 'read' as const,
          fieldKey,
        }
        const read: FieldFilterOrderAccess = field.access.read
        accepted = await read[kind]({ ...args, kind })
      } catch (error: any) {
        accessErrors.push({ error, tag: `${list.listKey}.${fieldKey}.access.read.${kind}` })
        continue
      }

      // short circuit the safe path
      if (accepted === true) continue

      // wrong type?
      if (typeof accepted !== 'boolean') {
        throw accessReturnError([
          {
            tag: `${list.listKey}.${fieldKey}.access.read.${kind}`,
            returned: typeof accepted,
          },
        ])
      }

      // only the first
      throw accessDeniedError(cannotForItemFields(kind, list, [fieldKey]))
    }
  }

  if (accessErrors.length) {
    throw extensionError('Access control', accessErrors)
  }
}

type FieldFilterOrderAccess = {
  [Kind in 'filter' | 'order']: FieldAccessControlFunction<
    Omit<
      FieldFilterItemAccessArgs<BaseListTypeInfo> | FieldOrderItemAccessArgs<BaseListTypeInfo>,
      'kind'
    > & { kind: Kind }
  >
}

export type ResolvedFieldAccessControl = {
  read: FieldFilterOrderAccess & {
    item: FieldAccessControlFunction<FieldReadItemAccessArgs<BaseListTypeInfo>>
  }
  create: FieldAccessControlFunction<FieldCreateItemAccessArgs<BaseListTypeInfo>>
  update: FieldAccessControlFunction<FieldUpdateItemAccessArgs<BaseListTypeInfo>>
  // delete: not supported
}

export function parseFieldAccessControl(
  access: FieldAccessControl<BaseListTypeInfo> | undefined,
  defaultAccess: FieldAccessControl<BaseListTypeInfo> | undefined
): ResolvedFieldAccessControl {
  const defaultResolvedAccess = defaultAccess
    ? parseFieldAccessControl(defaultAccess, undefined)
    : {
        read: {
          item: allowAll,
          filter: allowAll,
          order: allowAll,
        },
        create: allowAll,
        update: allowAll,
      }

  if (!access) {
    return defaultResolvedAccess
  }

  if (typeof access === 'function') {
    return {
      read: {
        item: access,
        filter: access,
        order: access,
      },
      create: access,
      update: access,
    }
  }

  let read = defaultResolvedAccess.read
  if (typeof access.read === 'function') {
    read = {
      item: access.read,
      filter: access.read,
      order: access.read,
    }
  } else if (access.read !== undefined) {
    read = access.read
  }

  return {
    read,
    create: access.create ?? defaultResolvedAccess.create,
    update: access.update ?? defaultResolvedAccess.update,
  }
}

export type ResolvedActionAccessControl = ActionAccessControlFunction<BaseListTypeInfo>

export type ResolvedListAccessControl = {
  operation: {
    query: {
      [Kind in QueryOperationKind]: ListQueryAccessControl<Kind, BaseListTypeInfo>
    }
    create: ListOperationAccessControl<'create', BaseListTypeInfo>
    update: ListOperationAccessControl<'update', BaseListTypeInfo>
    delete: ListOperationAccessControl<'delete', BaseListTypeInfo>
  }
  filter: {
    query: {
      [Kind in QueryOperationKind]: ListQueryFilterAccessControl<Kind, BaseListTypeInfo>
    }
    // create: not supported
    update: ListFilterAccessControl<'update', BaseListTypeInfo>
    delete: ListFilterAccessControl<'delete', BaseListTypeInfo>
  }
  item: {
    // query: not supported
    create: CreateListItemAccessControl<BaseListTypeInfo>
    update: UpdateListItemAccessControl<BaseListTypeInfo>
    delete: DeleteListItemAccessControl<BaseListTypeInfo>
  }
}

export function parseListAccessControl(
  access: ListAccessControlPre<BaseListTypeInfo>
): ResolvedListAccessControl {
  if (typeof access === 'function') {
    return {
      operation: {
        query: {
          one: access,
          many: access,
          count: access,
        },
        create: access,
        update: access,
        delete: access,
      },
      filter: {
        query: { one: allowAll, many: allowAll, count: allowAll },
        update: allowAll,
        delete: allowAll,
      },
      item: {
        create: allowAll,
        update: allowAll,
        delete: allowAll,
      },
    }
  }

  let { operation, filter, item } = access
  if (typeof operation === 'function') {
    operation = {
      query: operation,
      create: operation,
      update: operation,
      delete: operation,
    }
  }

  const query =
    typeof operation.query === 'function'
      ? { one: operation.query, many: operation.query, count: operation.query }
      : operation.query

  const queryFilter = filter?.query ?? allowAll

  return {
    operation: {
      query,
      create: operation.create,
      update: operation.update,
      delete: operation.delete,
    },
    filter: {
      query:
        typeof queryFilter === 'function'
          ? { one: queryFilter, many: queryFilter, count: queryFilter }
          : queryFilter,
      // create: not supported
      update: filter?.update ?? allowAll,
      delete: filter?.delete ?? allowAll,
    },
    item: {
      // query: not supported
      create: item?.create ?? allowAll,
      update: item?.update ?? allowAll,
      delete: item?.delete ?? allowAll,
    },
  }
}

export async function checkUniqueItemExists(
  uniqueInput: UniqueInputFilter,
  foreignList: InitialisedList,
  context: KeystoneContext,
  operation: string
) {
  const item = await context.db[foreignList.listKey].findOne({
    where: uniqueInput,
    select: { id: true },
  })

  if (item === null) throw accessDeniedError(cannotForItem(operation, foreignList))
  return { id: item.id }
}
