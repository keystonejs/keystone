import { expect, it, vi } from 'vitest'
import { compileQuery } from './compiler.ts'
import { fields } from './tests/fields.ts'

const compile = (source: string) => compileQuery(source, fields)
const error = (source: string) => {
  try {
    compile(source)
  } catch (error: any) {
    return { message: error.message, at: source.slice(error.start, error.end) }
  }
  throw new Error(`${source} compiled`)
}

it('joins the words at one level into a single search phrase', () => {
  expect(compile('')).toEqual({})
  expect(compile('jacket repair')).toEqual({ search: 'jacket repair' })
  expect(compile('jacket status:draft repair')).toEqual({
    AND: [{ search: 'jacket repair' }, { status: { in: ['draft'] } }],
  })
  expect(compile('"re: invoice" 10:30')).toEqual({ search: 're: invoice 10:30' })
})

it('compiles each value shape through the field operators', () => {
  expect(compile('label:jacket')).toEqual({ label: { contains: 'jacket' } })
  expect(compile('label:="jacket repair"')).toEqual({ label: { equals: 'jacket repair' } })
  expect(compile('label:starts_with(jack) label:ends_with("et")')).toEqual({
    AND: [{ label: { startsWith: 'jack' } }, { label: { endsWith: 'et' } }],
  })
  expect(compile('status:draft,published')).toEqual({ status: { in: ['draft', 'published'] } })
  expect(compile('count:>=3')).toEqual({ count: { gte: 3 } })
  expect(compile('count:1..5')).toEqual({ count: { gte: 1, lte: 5 } })
  expect(compile('done:false')).toEqual({ done: { equals: false } })
})

it('accepts a select option by value, or by label in any case', () => {
  expect(compile('status:Published')).toEqual({ status: { in: ['published'] } })
  expect(compile('status:"in review"')).toEqual({ status: { in: ['in review'] } })
  expect(error('status:archived')).toEqual({
    message: 'Choose one of: draft, published, in review.',
    at: 'archived',
  })
})

it('uses null for empty fields, and key:() for related items existing', () => {
  expect(compile('count:null')).toEqual({ count: { equals: null } })
  expect(compile('-author:null')).toEqual({ NOT: { author: null } })
  expect(compile('label:"null"')).toEqual({ label: { contains: 'null' } })
  expect(error('label:null')).toEqual({ message: 'Label is never empty.', at: 'null' })
  // `key:()` matches the empty filter: any related item.
  expect(compile('tags:()')).toEqual({ tags: { some: {} } })
  expect(compile('-tags:()')).toEqual({ NOT: { tags: { some: {} } } })
  expect(compile('author:()')).toEqual({ NOT: { author: null } })
  expect(error('tags:null')).toEqual({
    message: 'Tags is a list of items: use tags:() for any, -tags:() for none.',
    at: 'null',
  })
  expect(error('()')).toMatchObject({ message: 'Add a filter inside the parentheses.' })
})

it('negates terms, groups and words with -', () => {
  expect(compile('-status:draft')).toEqual({ NOT: { status: { in: ['draft'] } } })
  expect(compile('-(done:true count:1)')).toEqual({
    NOT: { AND: [{ done: { equals: true } }, { count: { equals: 1 } }] },
  })
  expect(compile('jacket -cheap')).toEqual({
    AND: [{ search: 'jacket' }, { NOT: { search: 'cheap' } }],
  })
})

it('requires parentheses to mix OR with other filters', () => {
  expect(compile('done:true OR count:1')).toEqual({
    OR: [{ done: { equals: true } }, { count: { equals: 1 } }],
  })
  expect(compile('black jacket OR coat')).toEqual({
    OR: [{ search: 'black jacket' }, { search: 'coat' }],
  })
  expect(compile('(done:true OR count:1) label:x')).toEqual({
    AND: [
      { OR: [{ done: { equals: true } }, { count: { equals: 1 } }] },
      { label: { contains: 'x' } },
    ],
  })
  expect(error('done:true OR count:1 label:x')).toEqual({
    message: 'Add parentheses to combine OR with other filters: (a OR b) c.',
    at: 'count:1 label:x',
  })
  expect(error('done:true OR')).toMatchObject({ message: 'Add a filter on both sides of OR.' })
})

it('filters related items with nested queries, and every with double negation', () => {
  expect(compile('author:(verified:true jane)')).toEqual({
    author: { AND: [{ authorSearch: 'jane' }, { verified: { equals: true } }] },
  })
  expect(compile('tags:(name:x)')).toEqual({ tags: { some: { name: { contains: 'x' } } } })
  expect(compile('-tags:(name:x)')).toEqual({
    NOT: { tags: { some: { name: { contains: 'x' } } } },
  })
  // Every tag matches = no tag fails to match.
  expect(compile('-tags:(-(name:x))')).toEqual({
    NOT: { tags: { some: { NOT: { name: { contains: 'x' } } } } },
  })
  expect(compile('author:(id:a1,a2) tags:(id:t1)')).toEqual({
    AND: [{ author: { id: { in: ['a1', 'a2'] } } }, { tags: { some: { id: { equals: 't1' } } } }],
  })
  expect(error('status:(x:1)')).toMatchObject({ message: 'Status has no related items to filter.' })
})

it('compares dates as whole days, and accepts relative dates', () => {
  vi.useFakeTimers({ now: new Date('2026-11-05T12:00:00Z') })
  try {
    expect(compile('finishBy:2026-11-05')).toEqual({
      finishBy: { gte: '2026-11-05T00:00:00.000Z', lt: '2026-11-06T00:00:00.000Z' },
    })
    expect(compile('finishBy:>2026-11-05')).toEqual({
      finishBy: { gte: '2026-11-06T00:00:00.000Z' },
    })
    expect(compile('finishBy:<=2026-11-05')).toEqual({
      finishBy: { lt: '2026-11-06T00:00:00.000Z' },
    })
    expect(compile('finishBy:today-6d..today')).toEqual({
      finishBy: { gte: '2026-10-30T00:00:00.000Z', lt: '2026-11-06T00:00:00.000Z' },
    })
    expect(compile('finishBy:<now-24h')).toEqual({ finishBy: { lt: '2026-11-04T12:00:00.000Z' } })
    expect(compile('finishBy:2026-11-03[Australia/Brisbane]')).toEqual({
      finishBy: { gte: '2026-11-02T14:00:00.000Z', lt: '2026-11-03T14:00:00.000Z' },
    })
    expect(error('finishBy:2026-11-05..2026-11-01').message).toBe(
      'The end must not be before the start.'
    )
    expect(error('finishBy:yesterday').message).toMatch(/today\/now/)
  } finally {
    vi.useRealTimers()
  }
})

it('reads quoted text as written, with #s around text containing quotes', () => {
  expect(compile('label:"a\\b"')).toEqual({ label: { contains: 'a\\b' } })
  expect(compile('label:#"say "hi""#')).toEqual({ label: { contains: 'say "hi"' } })
  expect(compile('label:##"a"#b"##')).toEqual({ label: { contains: 'a"#b' } })
  expect(compile('#"say "hi""# x')).toEqual({ search: 'say "hi" x' })
  expect(error('label:#"open"')).toMatchObject({ message: 'Close this text with "#.' })
})

it('checks function operators by name when compiling', () => {
  // Any name( parses as a function; the field decides which exist.
  expect(error('label:foo("x")')).toEqual({
    message: "Label can't be compared with foo().",
    at: 'foo(',
  })
  expect(error('count:starts_with(3)')).toMatchObject({
    message: "Count can't be compared with starts_with().",
  })
  expect(error('label:starts_with()')).toMatchObject({
    message: 'Enter a value inside starts_with()',
  })
  // ^ and $ are just text now.
  expect(compile('label:^x$')).toEqual({ label: { contains: '^x$' } })
})

it('explains unfinished and unsupported terms', () => {
  expect(error('status:')).toEqual({ message: 'Enter a value for Status.', at: 'status:' })
  expect(error('status: draft')).toEqual({ message: 'Enter a value for Status.', at: 'status:' })
  expect(error('status:a,,b')).toMatchObject({ message: 'Remove the extra comma.' })
  expect(error('count:1..')).toMatchObject({ message: 'Add the end of the range after ..' })
  expect(error('label:>3')).toEqual({ message: "Label can't be compared with >.", at: '>' })
  expect(error('done:yes')).toMatchObject({ message: 'Done is true or false.' })
  expect(error('count:1.5')).toMatchObject({ message: 'Enter a whole number.' })
  expect(error('-')).toMatchObject({ message: 'Add a filter after -.' })
  expect(error('()')).toMatchObject({ message: 'Add a filter inside the parentheses.' })
})

it('treats any word: as a filter and suggests quoting other text', () => {
  expect(error('re: invoice')).toEqual({
    message: 'There is no re filter. To search for text containing a colon, put it in quotes.',
    at: 're',
  })
  expect(error('http://example.com')).toMatchObject({ at: 'http' })
})

it('searches the related list for plain relationship values', () => {
  expect(compile('author:jane')).toEqual({ author: { authorSearch: 'jane' } })
  expect(compile('author:"jane austen"')).toEqual({ author: { authorSearch: 'jane austen' } })
  expect(compile('tags:sale')).toEqual({ tags: { some: { tagSearch: 'sale' } } })
  expect(compile('author:#a1')).toEqual({ author: { authorSearch: '#a1' } })
  expect(error('author:>jane')).toMatchObject({ message: "Author can't be compared with >." })
})

it('matches items by id:, with a list for several, like select values', () => {
  expect(compile('id:p1')).toEqual({ id: { equals: 'p1' } })
  expect(compile('id:p1,p2')).toEqual({ id: { in: ['p1', 'p2'] } })
  expect(compile('-id:p1 jacket')).toEqual({
    AND: [{ search: 'jacket' }, { NOT: { id: { equals: 'p1' } } }],
  })
  expect(compile('author:(id:a1) OR author:jane')).toEqual({
    OR: [{ author: { id: { equals: 'a1' } } }, { author: { authorSearch: 'jane' } }],
  })
  // `#` is only the picker's: `#p1` is a search word.
  expect(compile('#p1')).toEqual({ search: '#p1' })
  // Quoted when an id needs it, like any value.
  expect(compile('id:"p 1"')).toEqual({ id: { equals: 'p 1' } })
  expect(error('id:>p1')).toMatchObject({ message: "Post can't be compared with >." })
})

it('takes quoted empty text literally', () => {
  expect(compile('label:=""')).toEqual({ label: { equals: '' } })
  expect(compile('-label:=""')).toEqual({ NOT: { label: { equals: '' } } })
  expect(error('count:""')).toMatchObject({ message: 'Enter a number.' })
  // Without quotes it is still unfinished.
  expect(error('label:=')).toMatchObject({ message: 'Enter a value after =.' })
})

it('permits a trailing comma in a list', () => {
  expect(compile('status:draft,')).toEqual(compile('status:draft'))
  expect(compile('status:draft,published,')).toEqual(compile('status:draft,published'))
  // So an id: list still being picked applies as it is.
  expect(compile('author:(id:a1,)')).toEqual({ author: { id: { equals: 'a1' } } })
  expect(error('status:a,,')).toMatchObject({ message: 'Remove the extra comma.' })
})

it('reads a comma as "or, on this field", with a prefix or range per value', () => {
  // Plain values use the field's list operator; anything else is an OR.
  expect(compile('status:draft,published')).toEqual({ status: { in: ['draft', 'published'] } })
  expect(compile('label:starts_with("Review"),starts_with(Other)')).toEqual({
    OR: [{ label: { startsWith: 'Review' } }, { label: { startsWith: 'Other' } }],
  })
  expect(compile('count:<3,>10')).toEqual({ OR: [{ count: { lt: 3 } }, { count: { gt: 10 } }] })
  expect(compile('count:1..5,20..30')).toEqual({
    OR: [{ count: { gte: 1, lte: 5 } }, { count: { gte: 20, lte: 30 } }],
  })
  expect(compile('count:1,2')).toEqual({ OR: [{ count: { equals: 1 } }, { count: { equals: 2 } }] })
  expect(compile('count:>10,null')).toEqual({
    OR: [{ count: { gt: 10 } }, { count: { equals: null } }],
  })
  expect(compile('author:jane,null')).toEqual({
    OR: [{ author: { authorSearch: 'jane' } }, { author: null }],
  })
  expect(error('count:>')).toMatchObject({ message: 'Enter a value after >.' })
  expect(error('count:>1..5')).toMatchObject({ message: "Count can't take a range with >." })
})
