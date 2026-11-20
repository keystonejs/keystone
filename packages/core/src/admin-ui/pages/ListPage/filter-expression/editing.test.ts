import { expect, it } from 'vitest'
import { pasteIntoString } from './editing.ts'
import { fields } from './tests/fields.ts'

// | marks the caret, or both ends of the selection.
function paste(marked: string, text: string) {
  const from = marked.indexOf('|')
  const to = marked.lastIndexOf('|') - (marked.indexOf('|') === marked.lastIndexOf('|') ? 0 : 1)
  const source = marked.replaceAll('|', '')
  const edit = pasteIntoString(source, from, to, text, fields)
  if (!edit) return undefined
  const result = source.slice(0, edit.from) + edit.insert + source.slice(edit.to)
  return result.slice(0, edit.anchor) + '|' + result.slice(edit.anchor)
}

it('adds the #s that pasted text needs inside quoted text', () => {
  expect(paste('label:"a|b"', 'say "hi"')).toBe('label:#"asay "hi"|b"#')
  expect(paste('label:"|old|"', '"#')).toBe('label:##""#|"##')
  expect(paste('#"x|"# jacket', 'a"#b')).toBe('##"xa"#b|"## jacket')
  // Text that fits is pasted as usual.
  expect(paste('label:"a|"', 'b\\c')).toBeUndefined()
  expect(paste('label:#"a|"#', '"b')).toBeUndefined()
  // Only a selection inside the text.
  expect(paste('label:|"ab"', '"')).toBeUndefined()
})
