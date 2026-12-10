import { addSelection } from '../../../types/item-selection.ts'
import { Decimal, type BaseItem, type DBField, type KeystoneContext } from '../../../types/index.ts'
import type { PrismaFilter } from '../../../types/prisma.ts'
import { checkFilterOrderAccess, getQueryOperationAndFilterAccess } from '../access-control.ts'
import type { InitialisedList } from '../initialise-lists.ts'
import { weakMemoize } from '../utils.ts'
import {
  accessControlledFilter,
  noRelationshipFilterAccess,
  resolveUniqueWhereInput,
  type UniqueInputFilter,
} from '../where-inputs.ts'
import { scheduleBatch } from './schedule-batch.ts'

type Selection = Record<string, true> | undefined
type FindOneAccess = {
  filter: boolean | PrismaFilter
  getFieldBatch?: ReturnType<typeof createFindOneBatch>
}
type Request = {
  select: Selection
  resolve: (result: BaseItem | null | Promise<BaseItem | null>) => void
  reject: (error: unknown) => void
}
type ProjectionGroup = {
  select: Selection
  lookups: Map<string, Request[]>
}

function cloneItemValue(value: unknown): unknown {
  if (value === null || typeof value !== 'object') return value
  if (Decimal.isDecimal(value)) return new (value.constructor as typeof Decimal)(value)
  if (Array.isArray(value)) return value.map(cloneItemValue)
  return structuredClone(value)
}

export function canBatchFindOneField(fieldKey: string, field: DBField): boolean {
  if (field.kind !== 'scalar' || field.scalar !== 'String') return false
  if (field.mode === 'many' || (fieldKey !== 'id' && field.index !== 'unique')) return false

  const { nativeType } = field
  // Only batch variable-width text. Other native types can use different equality rules.
  return (
    nativeType === undefined ||
    /^(Text|VarChar\(\d+\)|TinyText|MediumText|LongText)$/.test(nativeType)
  )
}

const queueFindOneAccess = weakMemoize((context: KeystoneContext) =>
  weakMemoize((list: InitialisedList) => {
    let pending: Promise<FindOneAccess> | undefined
    return (batchFields: ReadonlySet<string>) => {
      pending ??= new Promise<void>(scheduleBatch).then(async () => {
        pending = undefined
        const filter = await getQueryOperationAndFilterAccess(list, context, 'one')
        if (filter === false) return { filter }
        return { filter, getFieldBatch: createFindOneBatch(context, list, filter, batchFields) }
      })
      return pending
    }
  })
)

export async function getFindOneAccess(
  context: KeystoneContext,
  list: InitialisedList
): Promise<FindOneAccess> {
  const { findOneBatchFields } = list.prisma
  if (findOneBatchFields) return queueFindOneAccess(context)(list)(findOneBatchFields)
  return { filter: await getQueryOperationAndFilterAccess(list, context, 'one') }
}

function createFindOneBatch(
  context: KeystoneContext,
  list: InitialisedList,
  access: true | PrismaFilter,
  batchFields: ReadonlySet<string>
) {
  const fields = new Map<string, ReturnType<typeof createFieldBatch>>()
  return (where: UniqueInputFilter) => {
    const keys = Object.keys(where)
    if (keys.length !== 1) return
    const [fieldKey] = keys
    if (!batchFields.has(fieldKey)) return

    let field = fields.get(fieldKey)
    if (!field) {
      field = createFieldBatch(context, list, fieldKey, access)
      fields.set(fieldKey, field)
    }
    return field
  }
}

function createFieldBatch(
  context: KeystoneContext,
  list: InitialisedList,
  fieldKey: string,
  access: true | PrismaFilter
) {
  const filterAccess = checkFilterOrderAccess(new Map([[list, [fieldKey]]]), context, 'filter')
  let pending: Map<string, Request[]> | undefined
  return async (where: UniqueInputFilter, select: Selection): Promise<BaseItem | null> => {
    await filterAccess
    const uniqueWhere = await resolveUniqueWhereInput(
      where,
      list,
      context,
      noRelationshipFilterAccess
    )
    const key = uniqueWhere[fieldKey]
    if (typeof key !== 'string') {
      return findFirst(context, list, access, { [fieldKey]: { equals: key } }, select)
    }

    const lookups = pending ?? new Map<string, Request[]>()
    if (!pending) {
      pending = lookups
      new Promise<void>(scheduleBatch)
        .then(() => {
          pending = undefined
          dispatch(context, list, fieldKey, access, lookups)
        })
        .catch(error => {
          for (const requests of lookups.values()) {
            for (const request of requests) request.reject(error)
          }
        })
    }

    return new Promise<BaseItem | null>((resolve, reject) => {
      const matching = lookups.get(key)
      if (matching) matching.push({ select, resolve, reject })
      else lookups.set(key, [{ select, resolve, reject }])
    })
  }
}

function dispatch(
  context: KeystoneContext,
  list: InitialisedList,
  fieldKey: string,
  access: true | PrismaFilter,
  lookups: Map<string, Request[]>
) {
  // Merge columns for each row before grouping rows that can share a Prisma query.
  const groups = new Map<string | undefined, ProjectionGroup>()
  for (const [key, requests] of lookups) {
    const merged = mergeSelections(requests)
    const select: Selection =
      merged && (Object.hasOwn(merged, fieldKey) ? merged : { ...merged, [fieldKey]: true })
    const projection = select && JSON.stringify(Object.keys(select).sort())
    let group = groups.get(projection)
    if (!group) {
      group = { select, lookups: new Map() }
      groups.set(projection, group)
    }
    group.lookups.set(key, requests)
  }
  for (const group of groups.values()) {
    dispatchGroup(context, list, fieldKey, access, group).catch(error => {
      for (const requests of group.lookups.values()) {
        for (const request of requests) request.reject(error)
      }
    })
  }
}

function mergeSelections(requests: Request[]): Selection {
  const [{ select }] = requests
  if (!select || requests.length === 1) return select

  const merged = { ...select }
  for (let index = 1; index < requests.length; index++) {
    if (!addSelection(merged, requests[index].select)) return undefined
  }
  return merged
}

async function dispatchGroup(
  context: KeystoneContext,
  list: InitialisedList,
  fieldKey: string,
  access: true | PrismaFilter,
  { select, lookups }: ProjectionGroup
) {
  const [[firstKey, firstRequests]] = lookups
  const [first] = firstRequests
  if (lookups.size === 1 && firstRequests.length === 1) {
    first.resolve(
      findFirst(context, list, access, { [fieldKey]: { equals: firstKey } }, first.select)
    )
    return
  }

  const items: BaseItem[] = await context.prisma[list.listKey].findMany({
    where: accessControlledFilter({ [fieldKey]: { in: [...lookups.keys()] } }, access),
    select,
  })
  const byKey = new Map<string, BaseItem>()
  for (const item of items) {
    const key = item[fieldKey]
    if (typeof key !== 'string') {
      throw new Error(
        `Batched ${list.listKey}.findOne requires a usable Prisma lookup column: ${fieldKey}`
      )
    }
    byKey.set(key, item)
  }
  const selectSize = select ? Object.keys(select).length : undefined
  for (const [key, requests] of lookups) {
    const item = byKey.get(key)
    if (!item) {
      for (const request of requests) request.resolve(null)
      continue
    }
    let usedOriginal = false
    for (const request of requests) {
      if (
        !usedOriginal &&
        (request.select === undefined || Object.keys(request.select).length === selectSize)
      ) {
        usedOriginal = true
        request.resolve(item)
      } else {
        request.resolve(projectItem(item, request.select))
      }
    }
  }
}

function projectItem(item: BaseItem, select: Selection): BaseItem {
  const keys = Object.keys(select ?? item)
  return Object.fromEntries(keys.map(column => [column, cloneItemValue(item[column])])) as BaseItem
}

function findFirst(
  context: KeystoneContext,
  list: InitialisedList,
  access: true | PrismaFilter,
  where: PrismaFilter,
  select: Selection
): Promise<BaseItem | null> {
  return context.prisma[list.listKey].findFirst({
    where: accessControlledFilter(where, access),
    select,
  })
}
