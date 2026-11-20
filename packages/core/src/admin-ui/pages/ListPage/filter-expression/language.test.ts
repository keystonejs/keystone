import { expect, it } from 'vitest'
import { resolveCursor } from './cursor.ts'
import {
  completionEdit,
  formatValue,
  suggestionsForContext,
  withTrailingSpace,
} from './language.ts'
import { fields } from './tests/fields.ts'

// | marks the caret.
function at(marked: string) {
  const cursor = marked.indexOf('|')
  const source = marked.replace('|', '')
  const context = resolveCursor(source, cursor, fields)
  return { source, context, options: suggestionsForContext(context) }
}
const labels = (marked: string) => at(marked).options.map(option => option.label)
function choose(marked: string, label: string, negative = false) {
  const { source, options } = at(marked)
  const option = options.find(option => option.label === label)!
  const edit = completionEdit(source, option, negative)
  const result = source.slice(0, edit.from) + edit.insert + source.slice(edit.to)
  return result.slice(0, edit.anchor) + '|' + result.slice(edit.anchor)
}

it('classifies the caret position', () => {
  expect(at('jack|').context).toMatchObject({ kind: 'element', prefix: 'jack', from: 0, to: 4 })
  expect(at('sta|tus:draft').context).toMatchObject({ kind: 'key', prefix: 'sta' })
  expect(at('status:|').context).toMatchObject({ kind: 'value', required: true })
  expect(at('status:dr|').context).toMatchObject({ kind: 'value', prefix: 'dr', required: false })
  expect(at('label:"jack|').context.kind).toBe('string')
  expect(at('"re: |').context.kind).toBe('string')
  expect(at('status:draft |').context).toMatchObject({ kind: 'element', afterElement: true })
  expect(at('tags:(na|').context).toMatchObject({ kind: 'element', prefix: 'na' })
  expect(at('tags:(na|').context.fields).toBe(fields.find(f => f.path === 'tags')!.fields)
  expect(at('-|').context.negated).toBe(true)
})

it('suggests fields, then values and value prefixes', () => {
  expect(labels('sta|')).toEqual(['Status'])
  expect(labels('|')).toEqual([
    'Label',
    'Status',
    'Count',
    'Done',
    'Finish by',
    'Author',
    'Tags',
    'ID',
  ])
  // An item of the list is id:, offered by its name rather than the list's.
  expect(labels('id|')).toEqual(['ID'])
  // In id:, the search results are the suggestions (see the editor).
  expect(labels('id:|')).toEqual([])
  expect(labels('author:|')[0]).toBe('Pick a specific item…')
  expect(choose('author:|', 'Pick a specific item…')).toBe('author:(id:|)')
  expect(choose('author:(|)', 'ID')).toBe('author:(id:|)')
  expect(labels('status:draft |')).toContain('Match either')
  // After a value: another for the same field ("or"), and for to-many, "and".
  expect(labels('status:draft |').slice(0, 1)).toEqual(['Or another value'])
  expect(labels('tags:sale |').slice(0, 2)).toEqual(['Or another value', 'And another value'])
  expect(labels('status:draft jack|')).not.toContain('Or another value')
  // Each entry of a list has its own prefix.
  expect(labels('label:starts_with("Review"),|')).toEqual([
    'contains',
    'is exactly',
    'starts with',
    'ends with',
  ])
  expect(labels('status:|')).toEqual(['Draft', 'Published', 'In review', 'Is empty'])
  expect(labels('status:pub|')).toEqual(['Published'])
  expect(labels('done:|')).toEqual(['true', 'false'])
  // A complete value lists every option to swap it; partial text narrows them.
  expect(labels('done:true|')).toEqual(['true', 'false'])
  expect(labels('done:t|')).toEqual(['true'])
  expect(labels('status:draft|')).toEqual(['Draft', 'Published', 'In review', 'Is empty'])
  expect(labels('status:dr|')).toEqual(['Draft'])
  // The default operator comes first; it has no prefix, so it inserts nothing.
  expect(labels('count:|')).toEqual([
    'equals',
    'greater than',
    'at least',
    'less than',
    'at most',
    'Is empty',
  ])
  expect(labels('label:|')).toEqual(['contains', 'is exactly', 'starts with', 'ends with'])
  // Text is quoted: its default operator starts the quotes. Numbers just type.
  expect(at('label:|').options[0]).toMatchObject({ text: '""', caret: 1 })
  expect(at('count:|').options[0]).toMatchObject({ detail: 'esc', text: '', dismiss: true })
  // Before a value without a prefix, the prefixes can be added.
  expect(labels('label:|"jacket"')).toEqual(['contains', 'is exactly', 'starts with', 'ends with'])
  expect(labels('author:|')).toEqual(['Pick a specific item…', 'Is empty', 'The author matching…'])
  expect(labels('tags:|')).toEqual([
    'Pick a specific item…',
    'Any tags matching…',
    'No tags matching…',
  ])
  // Inside a relationship filter: the top-level suggestions.
  expect(labels('author:(|)')).toEqual(['Name', 'Verified', 'ID'])
  expect(labels('author:(ver|)')).toEqual(['Verified'])
  expect(labels('label:"jack|')).toEqual([])
})

it('completes a term in steps', () => {
  expect(choose('sta|', 'Status')).toBe('status:|')
  expect(choose('sta|', 'Status', true)).toBe('-status:|')
  // Relationships go straight to a nested filter, caret inside.
  expect(choose('ta|', 'Tags')).toBe('tags:(|)')
  expect(choose('ta|', 'Tags', true)).toBe('-tags:(|)')
  expect(choose('aut|', 'Author')).toBe('author:(|)')
  expect(choose('sta|tus:draft', 'Status')).toBe('status:|draft')
  // Select options toggle in and out of the value list, replacing typed text.
  expect(choose('status:|', 'Published')).toBe('status:published|')
  expect(choose('status:dr| done:true', 'Draft')).toBe('status:draft| done:true')
  expect(choose('status:|', 'In review')).toBe('status:"in review"|')
  expect(choose('status:draft|', 'Published')).toBe('status:draft,published|')
  expect(choose('status:draft,pu|', 'Published')).toBe('status:draft,published|')
  expect(choose('status:pu|,draft', 'Published')).toBe('status:published,draft|')
  expect(choose('status:draft,"in review"|', 'Draft')).toBe('status:"in review"|')
  expect(choose('status:draft|', 'Draft')).toBe('status:|')
  expect(choose('status:draft|', 'Is empty')).toBe('status:draft,null|')
  expect(choose('-status:draft,|', 'Published')).toBe('-status:draft,published|')
  expect(choose('count:|', 'at least')).toBe('count:>=|')
  expect(choose('count:|>5', 'at most')).toBe('count:<=|5')
  expect(choose('label:|=jacket', 'contains')).toBe('label:|jacket')
  expect(choose('tags:|', 'Any tags matching…')).toBe('tags:(|)')
  expect(choose('tags:|', 'No tags matching…')).toBe('-tags:(|)')
  expect(choose('-tags:|', 'No tags matching…')).toBe('-tags:(|)')
  expect(choose('-tags:|', 'Any tags matching…')).toBe('tags:(|)')
  expect(choose('status:draft |', 'Match either')).toBe('status:draft OR |')
  expect(choose('status:draft |', 'Or another value')).toBe('status:draft,|')
  expect(choose('tags:sale |', 'And another value')).toBe('tags:sale tags:|')
  expect(choose('label:"Review",|', 'starts with')).toBe('label:"Review",starts_with("|")')
  // A function wraps the value, and changing operator keeps the value.
  expect(choose('label:|="jacket"', 'starts with')).toBe('label:starts_with("|jacket")')
  expect(choose('label:|starts_with("jacket")', 'is exactly')).toBe('label:="|jacket"')
  expect(choose('label:st|arts_with("jacket")', 'ends with')).toBe('label:ends_with("|jacket")')
  expect(choose('label:|"jacket"', 'ends with')).toBe('label:ends_with("|jacket")')
  // Added before quoted text, the caret moves on into it.
  expect(choose('label:|""', 'is exactly')).toBe('label:="|"')
  expect(choose('count:|5', 'at least')).toBe('count:>=|5')
})

it('writes values bare when that round-trips', () => {
  expect(formatValue('draft')).toBe('draft')
  expect(formatValue('in review')).toBe('"in review"')
  expect(formatValue('say "hi"')).toBe('#"say "hi""#')
  expect(formatValue('a "# b')).toBe('##"a "# b"##')
  expect(formatValue('null')).toBe('"null"')
  expect(formatValue('>5')).toBe('">5"')
  expect(formatValue('a,b')).toBe('"a,b"')
  expect(formatValue('2026-11-05[Australia/Sydney]')).toBe('2026-11-05[Australia/Sydney]')
})

it('adds a trailing space only after something finished', () => {
  expect(withTrailingSpace('status:draft')).toBe('status:draft ')
  for (const source of [
    'status:',
    'status:a,',
    'count:1..',
    '-',
    'tags:(',
    'label:"ja',
    'count:>=',
  ])
    expect(withTrailingSpace(source)).toBe(source)
})
