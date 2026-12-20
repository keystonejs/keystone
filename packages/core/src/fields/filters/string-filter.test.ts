import assert from 'node:assert/strict'
import { test } from 'node:test'

import { resolveString } from './internal.ts'
import {
  escapeLikePattern,
  resolveRequiredStringFilter,
  shouldEscapeLikePattern,
} from './string-filter.ts'

test('escapeLikePattern escapes %, _ and the escape character itself', () => {
  assert.equal(escapeLikePattern('%'), '\\%')
  assert.equal(escapeLikePattern('a_b'), 'a\\_b')
  assert.equal(escapeLikePattern('100%_done\\'), '100\\%\\_done\\\\')
  assert.equal(escapeLikePattern('plain text'), 'plain text')
})

test('escaping is only applied where LIKE has a default escape character', () => {
  assert.equal(shouldEscapeLikePattern('postgresql'), true)
  assert.equal(shouldEscapeLikePattern('mysql'), true)
  // SQLite has no default LIKE escape character and Prisma does not emit an
  // ESCAPE clause, so escaping would match a literal backslash instead.
  assert.equal(shouldEscapeLikePattern('sqlite'), false)
})

test('resolveRequiredStringFilter escapes contains/startsWith/endsWith on postgresql and mysql', () => {
  for (const provider of ['postgresql', 'mysql'] as const) {
    assert.deepEqual(
      resolveRequiredStringFilter(provider, {
        contains: '100%',
        startsWith: 'a_b',
        endsWith: 'c\\d',
        equals: '100%',
        not: { contains: '%' },
      }),
      {
        contains: '100\\%',
        startsWith: 'a\\_b',
        endsWith: 'c\\\\d',
        equals: '100%',
        not: { contains: '\\%' },
      }
    )
  }
})

test('resolveRequiredStringFilter leaves sqlite filters untouched', () => {
  const filter = { contains: '%', startsWith: 'a_b', not: { contains: '_' } }
  assert.equal(resolveRequiredStringFilter('sqlite', filter), filter)
  assert.equal(resolveRequiredStringFilter('postgresql', null), null)
})

test('resolveString escapes contains/startsWith/endsWith for optional fields', () => {
  assert.deepEqual(resolveString('postgresql', { contains: '%' }), {
    AND: [{ contains: '\\%', mode: undefined }, { not: null }, {}],
  })
  assert.deepEqual(resolveString('mysql', { not: { startsWith: 'a_b' } }), {
    AND: [{ NOT: [{ AND: [{ startsWith: 'a\\_b', mode: undefined }, { not: null }, {}] }] }, {}],
  })
  assert.deepEqual(resolveString('sqlite', { contains: '%' }), {
    AND: [{ contains: '%', mode: undefined }, { not: null }, {}],
  })
  assert.equal(resolveString('postgresql', null), null)
})
