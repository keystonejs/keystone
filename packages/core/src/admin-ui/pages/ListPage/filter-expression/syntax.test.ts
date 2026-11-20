import { readFileSync } from 'node:fs'
import { buildParserFile } from '@lezer/generator'
import { expect, it } from 'vitest'
import { EditorState } from '@codemirror/state'
import { ensureSyntaxTree } from '@codemirror/language'
import { filterLanguage, queryHighlights, syntaxError, syntaxTree } from './syntax.ts'
import { fields } from './tests/fields.ts'

const tree = (source: string) =>
  syntaxTree(source)
    .toString()
    .replace(/^Query\(OrExpression\((.*)\)\)$/, '$1')

it('keeps the generated parser and token IDs in sync with the grammar', () => {
  const generated = buildParserFile(
    readFileSync(new URL('./filter.grammar', import.meta.url), 'utf8'),
    { typeScript: true }
  )
  expect(generated.parser.trim()).toBe(
    readFileSync(new URL('./parser.ts', import.meta.url), 'utf8').trim()
  )
  expect(generated.terms.trim()).toBe(
    readFileSync(new URL('./parser.terms.ts', import.meta.url), 'utf8').trim()
  )
})

it('uses the same grammar in CodeMirror and standalone parsing', () => {
  const source = 'jacket status:draft (a:1 OR b:2)'
  const state = EditorState.create({ doc: source, extensions: [filterLanguage] })
  expect(ensureSyntaxTree(state, source.length)?.toString()).toBe(syntaxTree(source).toString())
})

it('reads words as search text and key:value as terms', () => {
  expect(tree('jacket repair')).toBe('AndExpression(Search(Word),Search(Word))')
  expect(tree('status:draft')).toBe(
    'AndExpression(Term(Key,Colon,TermValue(ValueList(Entry(Item(Bare))))))'
  )
  expect(tree('"re: invoice" 10:30')).toBe('AndExpression(Search(String),Search(Word))')
  expect(tree('label:"jacket repair"')).toBe(
    'AndExpression(Term(Key,Colon,TermValue(ValueList(Entry(Item(ValueString))))))'
  )
})

it('reads quoted text without escapes, and #"…"# text containing quotes', () => {
  const value = (item: string) =>
    `AndExpression(Term(Key,Colon,TermValue(ValueList(Entry(Item(${item}))))))`
  expect(tree('label:"a\\"')).toBe(value('ValueString'))
  expect(tree('label:#"say "hi""#')).toBe(value('ValueString'))
  expect(tree('label:##"a"#b"##')).toBe(value('ValueString'))
  expect(tree('#"say "hi""# jacket')).toBe('AndExpression(Search(String),Search(Word))')
  // `#` still starts references and pickers.
  expect(tree('author:#a1')).toBe(value('RefValue'))
  expect(tree('#a1')).toBe('AndExpression(ItemRef)')
  expect(tree('author:#(jane)')).toContain('Picker')
})

it('parses value prefixes, lists, ranges and nested filters', () => {
  expect(tree('count:>=3')).toBe(
    'AndExpression(Term(Key,Colon,TermValue(ValueList(Entry(Sigil,Item(Bare))))))'
  )
  expect(tree('status:draft,published')).toBe(
    'AndExpression(Term(Key,Colon,TermValue(ValueList(Entry(Item(Bare)),ValueComma,Entry(Item(Bare))))))'
  )
  expect(tree('finishBy:today-6d..today')).toBe(
    'AndExpression(Term(Key,Colon,TermValue(ValueList(Entry(Range(Item(Bare),RangeDots,Item(Bare)))))))'
  )
  expect(tree('count:1.5')).toBe(
    'AndExpression(Term(Key,Colon,TermValue(ValueList(Entry(Item(Bare))))))'
  )
  expect(tree('tags:(name:x)')).toBe(
    'AndExpression(Term(Key,Colon,TermValue(NestedQuery(NestedOpen,OrExpression(AndExpression(Term(Key,Colon,TermValue(ValueList(Entry(Item(Bare))))))),CloseParen))))'
  )
})

it('ends a term at whitespace', () => {
  // `status: draft` is an unfinished term followed by a search word.
  expect(tree('status: draft')).toBe('AndExpression(Term(Key,Colon),Search(Word))')
  expect(tree('status:draft, published')).toBe(
    'AndExpression(Term(Key,Colon,TermValue(ValueList(Entry(Item(Bare)),ValueComma))),Search(Word))'
  )
  expect(tree('tags: (name:x)')).toContain('Term(Key,Colon),Group(')
})

it('reads OR only in capitals and - only directly before an element', () => {
  expect(tree('a OR b')).toBe('AndExpression(Search(Word)),Or,AndExpression(Search(Word))')
  expect(tree('black or white ORANGE')).toBe(
    'AndExpression(Search(Word),Search(Word),Search(Word),Search(Word))'
  )
  expect(tree('-status:draft')).toBe(
    'AndExpression(Negation(Minus,Term(Key,Colon,TermValue(ValueList(Entry(Item(Bare)))))))'
  )
  expect(tree('-(a b)')).toContain('Negation(Minus,Group(')
  expect(tree('a - b')).toBe('AndExpression(Search(Word),Search(Word),Search(Word))')
  expect(tree('count:-5')).toBe(
    'AndExpression(Term(Key,Colon,TermValue(ValueList(Entry(Item(Bare))))))'
  )
})

it('keeps unfinished input local while typing', () => {
  expect(tree('status:')).toBe('AndExpression(Term(Key,Colon))')
  expect(tree('status:draft,')).toBe(
    'AndExpression(Term(Key,Colon,TermValue(ValueList(Entry(Item(Bare)),ValueComma))))'
  )
  expect(tree('count:1..')).toBe(
    'AndExpression(Term(Key,Colon,TermValue(ValueList(Entry(Range(Item(Bare),RangeDots))))))'
  )
  expect(tree('-')).toBe('AndExpression(Negation(Minus))')
  // Typing a field before an existing filter cannot swallow it.
  expect(tree('st status:draft')).toBe(
    'AndExpression(Search(Word),Term(Key,Colon,TermValue(ValueList(Entry(Item(Bare))))))'
  )
  expect(tree('a:1 O b:2')).toBe(
    'AndExpression(Term(Key,Colon,TermValue(ValueList(Entry(Item(Bare))))),Search(Word),Term(Key,Colon,TermValue(ValueList(Entry(Item(Bare))))))'
  )
})

it('reports unbalanced parentheses where they are', () => {
  expect(syntaxError(syntaxTree('(a b').topNode, '(a b')).toMatchObject({
    message: 'Close this group with ).',
  })
  expect(syntaxError(syntaxTree('a b)').topNode, 'a b)')).toMatchObject({
    message: 'Remove this ), it has no matching (.',
    start: 3,
    end: 4,
  })
})

it('highlights fields, operators, values and keywords', () => {
  const roles = queryHighlights('jacket -count:>=3 OR tags:(name:x)', fields).map(
    token => `${token.text}:${token.role}`
  )
  expect(roles).toEqual([
    'jacket:search',
    '-:keyword',
    'count:field',
    '::punctuation',
    '>=:operator',
    '3:value',
    'OR:keyword',
    'tags:field',
    '::punctuation',
    '(:punctuation',
    'name:field',
    '::punctuation',
    'x:value',
    '):punctuation',
  ])
})

it('parses #( ) pickers as values and on their own', () => {
  expect(tree('author:#(jane verified:true)')).toBe(
    'AndExpression(Term(Key,Colon,TermValue(ValueList(Entry(Item(Picker(ValuePickOpen,OrExpression(AndExpression(Search(Word),Term(Key,Colon,TermValue(ValueList(Entry(Item(Bare))))))),CloseParen)))))))'
  )
  expect(tree('#(jane)')).toBe(
    'AndExpression(Picker(PickOpen,OrExpression(AndExpression(Search(Word))),CloseParen))'
  )
  expect(tree('author:#a1')).toContain('Entry(Item(RefValue))')
})

it('highlights the # of a picker as a keyword and its parentheses alike', () => {
  const roles = queryHighlights('author:(#())', fields).map(token => `${token.text}:${token.role}`)
  expect(roles).toEqual([
    'author:field',
    '::punctuation',
    '(:punctuation',
    '#:keyword',
    '(:punctuation',
    '):punctuation',
    '):punctuation',
  ])
})
