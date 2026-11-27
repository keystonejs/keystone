// @vitest-environment jsdom
import { expect, it, vi } from 'vitest'
import {
  completionStatus,
  currentCompletions,
  selectedCompletionIndex,
} from '@codemirror/autocomplete'
import type { EditorView } from '@codemirror/view'
import { makeEditor } from './tests/editor.tsx'
import { fields } from './tests/fields.ts'

const authors = [
  { id: 'author-1', label: 'Jane Austen' },
  { id: 'author-2', label: 'Emily Brontë' },
]

it('builds a term from a field, then a value, then moves on with space', async () => {
  const editor = await makeEditor('|', fields)
  await editor.type('sta')
  expect(editor.snapshot()).toMatchInlineSnapshot(`
    sta|

    [x] Status  status:
  `)
  await editor.press('Enter')
  expect(editor.snapshot()).toMatchInlineSnapshot(`
    status:|

    [x]   Draft          draft
    [ ]   Published  published
    [ ]   In review  in review
    [ ]   Is empty        null
  `)
  await editor.press('ArrowDown')
  await editor.press('Enter')
  expect(editor.snapshot()).toMatchInlineSnapshot(`
    status:published|

    [ ]   Draft          draft
    [x] ✓ Published  published
    [ ]   In review  in review
    [ ]   Is empty        null
  `)
  // Select values toggle: the highlight stays to toggle again or move on.
  await editor.press('ArrowUp')
  await editor.press('Enter')
  expect(editor.snapshot()).toMatchInlineSnapshot(`
    status:published,draft|

    [x] ✓ Draft          draft
    [ ] ✓ Published  published
    [ ]   In review  in review
    [ ]   Is empty        null
  `)
  await editor.press('ArrowDown')
  await editor.press('Enter')
  expect(editor.snapshot()).toMatchInlineSnapshot(`
    status:draft|

    [ ] ✓ Draft          draft
    [x]   Published  published
    [ ]   In review  in review
    [ ]   Is empty        null
  `)
  // Space ends the filter, then Enter applies.
  await editor.type(' ')
  expect(editor.snapshot().content).toBe('status:draft |')
  await editor.press('Enter')
  expect(editor.applied).toHaveBeenCalledWith('status:draft ')
})

it('applies plain search with Enter instead of an untouched suggestion', async () => {
  const editor = await makeEditor('jacket |', fields)
  await editor.press('Enter')
  expect(editor.applied).toHaveBeenCalledWith('jacket ')
})

it('excludes a field when it is chosen with Shift held', async () => {
  const editor = await makeEditor('sta|', fields)
  await editor.shift(true)
  expect(editor.snapshot()).toMatchInlineSnapshot(`
    sta|

    [x] Not status  -status:
  `)
  await editor.press('Enter', { shift: true })
  await editor.shift(false)
  expect(editor.snapshot().content).toBe('-status:|')
  // Relationships show their excluded nested form, and swap back on release.
  const tags = await makeEditor('ta|', fields)
  await tags.shift(true)
  expect(tags.snapshot().autocomplete[0]).toMatchObject({ label: 'Not tags', detail: '-tags:()' })
  await tags.shift(false)
  expect(tags.snapshot().autocomplete[0]).toMatchObject({ label: 'Tags', detail: 'tags:()' })
})

it('selects the matching value as it is typed', async () => {
  const editor = await makeEditor('status:|', fields)
  await editor.type('pub')
  expect(editor.snapshot()).toMatchInlineSnapshot(`
    status:pub|

    [x]   Published  published
  `)
  await editor.press('Enter')
  expect(editor.snapshot().content).toBe('status:published|')
  // Typing after a comma narrows the options again; the typed text is replaced.
  await editor.type(',dr')
  await editor.press('Enter')
  expect(editor.snapshot().content).toBe('status:published,draft|')
})

it('offers the other values for a complete one, without taking Enter', async () => {
  const editor = await makeEditor('done:true|', fields)
  expect(editor.snapshot()).toMatchInlineSnapshot(`
    done:true|

    [ ] true
    [ ] false
  `)
  await editor.press('Enter')
  expect(editor.applied).toHaveBeenCalledWith('done:true')
})

it('joins a typed comma onto the value before it', async () => {
  const editor = await makeEditor('status:draft |', fields)
  await editor.type(',')
  expect(editor.snapshot()).toMatchInlineSnapshot(`
    status:draft,|

    [x] ✓ Draft          draft
    [ ]   Published  published
    [ ]   In review  in review
    [ ]   Is empty        null
  `)
})

it('starts a text value in quotes with its default operator, contains', async () => {
  const editor = await makeEditor('|', fields)
  await editor.type('lab')
  await editor.press('Enter')
  expect(editor.snapshot()).toMatchInlineSnapshot(`
    label:|

    [x] contains
    [ ] is exactly               =
    [ ] starts with  starts_with()
    [ ] ends with      ends_with()
  `)
  await editor.press('Enter')
  // There are no completions while editing the text.
  expect(editor.snapshot()).toMatchInlineSnapshot(`
    label:"|"

    (no completions)
  `)
  await editor.type('jacket')
  expect(editor.snapshot()).toMatchInlineSnapshot(`
    label:"jacket|"

    (no completions)
  `)
  const exactly = await makeEditor('label:|', fields)
  await exactly.choose('is exactly')
  expect(exactly.snapshot().content).toBe('label:="|"')
  const starts = await makeEditor('label:|', fields)
  await starts.choose('starts with')
  expect(starts.snapshot().content).toBe('label:starts_with("|")')
})

it('offers the operators before existing text', async () => {
  const editor = await makeEditor('label:|"jacket"', fields)
  await editor.choose('ends with')
  expect(editor.snapshot().content).toBe('label:ends_with("|jacket")')
})

it('quotes typed text, but keeps a function name being typed', async () => {
  const text = await makeEditor('label:|', fields)
  await text.type('j')
  expect(text.snapshot().content).toBe('label:"j|"')
  // `s` could start starts_with, so it waits; `a` can't, so both are text.
  const word = await makeEditor('label:|', fields)
  await word.type('s')
  expect(word.snapshot()).toMatchInlineSnapshot(`
    label:s|

    [x] starts with  starts_with()
  `)
  await word.type('a')
  expect(word.snapshot().content).toBe('label:"sa|"')
  const call = await makeEditor('label:|', fields)
  await call.type('starts_with(j')
  expect(call.snapshot().content).toBe('label:starts_with("j|")')
  const chosen = await makeEditor('label:|', fields)
  await chosen.type('end')
  await chosen.choose('ends with')
  expect(chosen.snapshot().content).toBe('label:ends_with("|")')
  const prefixed = await makeEditor('label:|', fields)
  await prefixed.type('=j')
  expect(prefixed.snapshot().content).toBe('label:="j|"')
  const number = await makeEditor('count:|', fields)
  await number.type('3')
  expect(number.snapshot().content).toBe('count:3|')
  const select = await makeEditor('status:|', fields)
  await select.type('d')
  expect(select.snapshot().content).toBe('status:d|')
})

it('offers value prefixes for a number, then waits for the number', async () => {
  const editor = await makeEditor('count:|', fields)
  await editor.choose('at least')
  expect(editor.snapshot()).toMatchInlineSnapshot(`
    count:>=|

    (no completions)
  `)
  await editor.type('3')
  expect(editor.snapshot().content).toBe('count:>=3|')
})

it('adds #s to text as it comes to contain quotes, rather than escaping them', async () => {
  const editor = await makeEditor('label:"a|b"', fields)
  await editor.type('"')
  expect(editor.snapshot().content).toBe('label:#"a"|b"#')
  await editor.type('#')
  expect(editor.snapshot().content).toBe('label:##"a"#|b"##')
  // A backslash is just text.
  const backslash = await makeEditor('label:"a|"', fields)
  await backslash.type('\\')
  expect(backslash.snapshot().content).toBe('label:"a\\|"')
  // The closing delimiter is stepped over as a whole.
  const end = await makeEditor('label:#"a"b|"#', fields)
  await end.type('"')
  expect(end.snapshot().content).toBe('label:#"a"b"#|')
  const empty = await makeEditor('label:#"|"#', fields)
  await empty.press('Backspace')
  expect(empty.snapshot().content).toBe('label:|')
})

it('pairs quotes and steps over the closing one', async () => {
  const editor = await makeEditor('label:|', fields)
  await editor.type('"jacket ')
  expect(editor.snapshot().content).toBe('label:"jacket |"')
  await editor.type('"')
  expect(editor.snapshot().content).toBe('label:"jacket "|')
  const inner = await makeEditor('label:"a|b"', fields)
  await inner.type('(')
  expect(inner.snapshot().content).toBe('label:"a(|b"')
})

it('picks related items by searching in id:, toggling them like select values', async () => {
  const search = vi.fn(async () => authors)
  const onReference = vi.fn()
  const editor = await makeEditor('author:|', fields, { search, onReference })
  expect(editor.snapshot()).toMatchInlineSnapshot(`
    author:|

    [x] Pick a specific item…  (id:)
    [ ] Is empty                null
    [ ] The author matching…      ()
  `)
  await editor.press('Enter')
  // The id: value is a search of authors; the first result is highlighted.
  expect(editor.snapshot()).toMatchInlineSnapshot(`
    author:(id:|)

    [x]   Jane Austen   author-1
    [ ]   Emily Brontë  author-2
  `)
  await editor.type('jan')
  expect(search).toHaveBeenLastCalledWith(
    fields.find(f => f.path === 'author')!.fields!.find(f => f.kind === 'id'),
    'jan'
  )
  // Enter toggles the item in, replacing the search, ready for the next one.
  await editor.press('Enter')
  expect(editor.snapshot().content).toBe('author:(id:author-1,|)')
  expect(onReference).toHaveBeenCalledWith('Author', authors[0])
  expect(editor.snapshot()).toMatchInlineSnapshot(`
    author:(id:author-1,|)

    [x] ✓ Jane Austen   author-1
    [ ]   Emily Brontë  author-2
  `)
  await editor.press('ArrowDown')
  await editor.press('Enter')
  expect(editor.snapshot().content).toBe('author:(id:author-1,author-2,|)')
  // The toggled item stays highlighted, so Enter takes it out again.
  await editor.press('Enter')
  expect(editor.snapshot().content).toBe('author:(id:author-1,|)')
  // Escape finishes: the trailing comma goes, and the caret moves on.
  await editor.press('Escape')
  expect(editor.snapshot().content).toBe('author:(id:author-1) |')
})

it('narrows the search for items by the filters around id:', async () => {
  const search = vi.fn(async () => authors)
  const editor = await makeEditor('author:(verified:true id:ja|)', fields, { search })
  expect(search).toHaveBeenLastCalledWith(
    fields.find(f => f.path === 'author')!.fields!.find(f => f.kind === 'id'),
    'verified:true ja'
  )
  // Space with nothing typed finishes, like select values.
  await editor.press('Enter')
  expect(editor.snapshot().content).toBe('author:(verified:true id:author-1,|)')
  await editor.type(' ')
  expect(editor.snapshot().content).toBe('author:(verified:true id:author-1) |')
  // At the top level, the rest of the query narrows the list's own items.
  const own = await makeEditor('status:draft id:|', fields, { search })
  expect(search).toHaveBeenLastCalledWith(
    fields.find(f => f.kind === 'id'),
    'status:draft'
  )
  await own.press('Enter')
  expect(own.snapshot().content).toBe('status:draft id:author-1,|')
})

it('works inside a relationship filter as at the top level', async () => {
  const search = vi.fn(async () => authors)
  const editor = await makeEditor('aut|', fields, { search })
  await editor.press('Enter')
  expect(editor.snapshot()).toMatchInlineSnapshot(`
    author:(|)

    [ ] Name          name:
    [ ] Verified  verified:
    [ ] ID              id:
  `)
  // A field prefix highlights the field; other words are a search of authors.
  await editor.type('ver')
  expect(editor.snapshot()).toMatchInlineSnapshot(`
    author:(ver|)

    [x] Verified  verified:
  `)
  const searching = await makeEditor('author:(jan|)', fields, { search })
  expect(searching.snapshot().autocomplete).toEqual([])
})

it('applies a relationship search typed without picking an item', async () => {
  const editor = await makeEditor('author:jan|', fields, { search: async () => authors })
  await editor.press('Enter')
  expect(editor.applied).toHaveBeenCalledWith('author:jan')
})

it('checks items already in an id: list, and # is just text', async () => {
  const search = vi.fn(async () => authors)
  const more = await makeEditor('id:p1,author-2,|', fields, { search })
  expect(more.snapshot()).toMatchInlineSnapshot(`
    id:p1,author-2,|

    [x]   Jane Austen   author-1
    [ ] ✓ Emily Brontë  author-2
  `)
  await more.press('Enter')
  expect(more.snapshot().content).toBe('id:p1,author-2,author-1,|')
  // Escape with nothing picked just closes the menu.
  const none = await makeEditor('id:|', fields, { search })
  await none.press('Escape')
  expect(none.snapshot().content).toBe('id:|')
  // `#ja` is a search, not a pick.
  const text = await makeEditor('author:#ja|', fields, { search })
  expect(text.snapshot().autocomplete).toEqual([])
})

it('shows looked-up references as chips, and unknown items as such', async () => {
  const editor = await makeEditor(
    'author:(id:author-1) author:(id:gone) id:p1,p2 author:(id:pending) |',
    fields,
    {
      labels: new Map([
        ['Author:author-1', 'Jane Austen'],
        ['Author:gone', null],
        ['Post:p1', 'First post'],
        ['Post:p2', 'Second post'],
      ]),
    }
  )
  const chips = Array.from(editor.view.dom.querySelectorAll('.cm-filter-reference'))
  expect(chips.map(chip => chip.firstChild?.textContent)).toEqual([
    'Jane Austen',
    'Unknown author',
    'First post',
    'Second post',
  ])
  expect(chips[0].querySelector('a')?.getAttribute('href')).toBe('/authors/author-1')
  // A pill replaces the `="…"` entry; `id:` and commas stay text.
  expect(editor.view.contentDOM.textContent).toContain('author:(id:Jane Austen↗)')
  expect(editor.view.contentDOM.textContent).toContain('id:First post↗,Second post↗')
})

it('shows a pill as its text while a selection overlaps it', async () => {
  const editor = await makeEditor('id:p1,p2 jacket|', fields, {
    labels: new Map([
      ['Post:p1', 'First post'],
      ['Post:p2', 'Second post'],
    ]),
  })
  const pills = () =>
    Array.from(editor.view.dom.querySelectorAll('.cm-filter-reference')).map(
      pill => pill.firstChild?.textContent
    )
  expect(pills()).toEqual(['First post', 'Second post'])
  // Selecting across the second pill shows it as text; the first stays.
  editor.view.dispatch({ selection: { anchor: 7, head: 12 } })
  expect(pills()).toEqual(['First post'])
  expect(editor.view.contentDOM.textContent).toContain('id:First post↗,p2 jacket')
  editor.view.dispatch({ selection: { anchor: 15 } })
  expect(pills()).toEqual(['First post', 'Second post'])
  // Clicking a pill selects it, so it shows as text, ready to edit or replace.
  editor.view.dom
    .querySelector('.cm-filter-reference')!
    .dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
  expect(pills()).toEqual(['Second post'])
  expect(editor.view.state.selection.main).toMatchObject({ from: 3, to: 5 })
})

it('formats, moves search words first and applies on blur', async () => {
  const editor = await makeEditor('status:draft   jacket|', fields, { applyOnBlur: true })
  await editor.blur()
  expect(editor.applied).toHaveBeenCalledWith('jacket status:draft ')
  expect(editor.view.state.doc.toString()).toBe('jacket status:draft ')
})

it('does not apply an unfinished filter on blur', async () => {
  const editor = await makeEditor('status:|', fields, { applyOnBlur: true })
  await editor.blur()
  expect(editor.applied).not.toHaveBeenCalled()
})

it('excludes the filter at the caret with Alt+Shift+N, and includes it again', async () => {
  const editor = await makeEditor('jacket status:dr|aft', fields)
  const menu = editor.view.dom.querySelector('.cm-tooltip-autocomplete')
  expect(menu).not.toBeNull()
  // Holding Shift for the shortcut doesn't switch labels to their exclude forms.
  editor.view.contentDOM.dispatchEvent(
    new KeyboardEvent('keydown', { key: 'Shift', shiftKey: true, bubbles: true })
  )
  editor.view.contentDOM.dispatchEvent(
    new KeyboardEvent('keydown', { key: 'Alt', altKey: true, shiftKey: true, bubbles: true })
  )
  expect(editor.view.dom.classList.contains('cm-filter-shift')).toBe(false)
  await editor.press('n', { alt: true, shift: true })
  // The same menu stays open through the edit.
  expect(editor.view.dom.querySelector('.cm-tooltip-autocomplete')).toBe(menu)
  expect(editor.snapshot().content).toBe('jacket -status:dr|aft')
  await editor.press('n', { alt: true, shift: true })
  expect(editor.snapshot().content).toBe('jacket status:dr|aft')
})

it('keeps the same menu open while the cursor moves', async () => {
  const editor = await makeEditor('jacket status:dr|aft', fields)
  const menu = editor.view.dom.querySelector('.cm-tooltip-autocomplete')
  expect(menu).not.toBeNull()
  // Including moves made before the completions for the last one arrive.
  for (const anchor of [15, 16, 17, 14, 13, 9]) {
    editor.view.dispatch({ selection: { anchor }, userEvent: 'select' })
    expect(editor.view.dom.querySelector('.cm-tooltip-autocomplete')).toBe(menu)
  }
  await vi.waitFor(() => expect(completionStatus(editor.view.state)).toBe('active'))
  expect(editor.view.dom.querySelector('.cm-tooltip-autocomplete')).toBe(menu)
})

it('reserves the wider of exclude and include in the hints, so the menu keeps its size', async () => {
  const swap = (editor: { view: { dom: Element } }) =>
    [...(editor.view.dom.querySelector('.cm-filter-completion-hint-swap')?.children ?? [])].map(
      word =>
        `${word.textContent}${word.classList.contains('cm-filter-completion-hint-reserved') ? ' (reserved)' : ''}`
    )
  const editor = await makeEditor('jacket status:dr|aft', fields)
  await vi.waitFor(() => expect(swap(editor)).toEqual(['exclude', 'include (reserved)']))
  await editor.press('n', { alt: true, shift: true })
  await vi.waitFor(() => expect(swap(editor)).toEqual(['include', 'exclude (reserved)']))
})

it('highlights the select option for the entry the caret moves onto', async () => {
  const highlighted = (editor: { view: EditorView }) =>
    currentCompletions(editor.view.state)[selectedCompletionIndex(editor.view.state) ?? -1]?.label
  const editor = await makeEditor('status:draft,pub|lished', fields)
  await vi.waitFor(() => expect(highlighted(editor)).toBe('Published'))
  editor.view.dispatch({ selection: { anchor: 9 }, userEvent: 'select' })
  await vi.waitFor(() => expect(highlighted(editor)).toBe('Draft'))
  editor.view.dispatch({ selection: { anchor: 19 }, userEvent: 'select' })
  await vi.waitFor(() => expect(highlighted(editor)).toBe('Published'))
})

it('excludes or groups the selected filters with Alt+Shift+N and Alt+Shift+G', async () => {
  const editor = await makeEditor('|status:draft done:true|', fields)
  await editor.press('n', { alt: true, shift: true })
  expect(editor.snapshot().content).toBe('|-(status:draft done:true)|')
  await editor.press('n', { alt: true, shift: true })
  expect(editor.snapshot().content).toBe('|(status:draft done:true)|')
})

it('shows the keyboard hints that apply to the open completions', async () => {
  const hints = (editor: { view: { dom: Element } }) =>
    editor.view.dom.querySelector('.cm-tooltip-autocomplete')?.getAttribute('data-hints')
  const field = await makeEditor('sta|', fields)
  await vi.waitFor(() => expect(hints(field)).toBe('↵ choose   ↑↓ move   ⇧ exclude   esc close'))
  // Value suggestions have no Shift form, so the full shortcut is shown. Select
  // options toggle, and space finishes the filter.
  const value = await makeEditor('status:pub|', fields)
  await vi.waitFor(() =>
    expect(hints(value)).toBe('↵ toggle   ↑↓ move   space done   Alt+⇧N exclude   esc close')
  )
  const negated = await makeEditor('-status:pub|', fields)
  await vi.waitFor(() => expect(hints(negated)).toContain('Alt+⇧N include'))
  const after = await makeEditor('status:draft |', fields)
  await vi.waitFor(() => expect(hints(after)).toBe('↵ apply   ↑↓ move   ⇧ exclude   esc close'))
})

it('reports date values to the picker and writes its choice', async () => {
  const onDateContext = vi.fn()
  const editor = await makeEditor('finishBy:|', fields, { onDateContext })
  await vi.waitFor(() =>
    expect(onDateContext).toHaveBeenLastCalledWith(
      expect.objectContaining({ range: true, values: [] })
    )
  )
  const context = onDateContext.mock.lastCall![0]
  context.choose(['today-6d', 'today'])
  expect(editor.snapshot().content).toBe('finishBy:today-6d..today |')
})

it('toggles several picker results, keeping the filters that narrow them', async () => {
  const onPick = vi.fn()
  const editor = await makeEditor('status:draft ja|', fields, {
    picker: { items: authors, selection: 'many', selected: ['author-2'], onPick },
  })
  expect(editor.snapshot()).toMatchInlineSnapshot(`
    status:draft ja|

    [x]   Jane Austen   author-1
    [ ] ✓ Emily Brontë  author-2
  `)
  await editor.press('Enter')
  expect(onPick).toHaveBeenCalledWith(authors[0])
  // The search words go and the filters stay; the picked item stays highlighted.
  expect(editor.snapshot().content).toBe('status:draft |')
  await editor.update({
    picker: { items: authors, selection: 'many', selected: ['author-2', 'author-1'], onPick },
  })
  expect(editor.snapshot()).toMatchInlineSnapshot(`
    status:draft |

    [ ] Or another value          ,
    [ ] Label                label:
    [ ] Status              status:
    [ ] Count                count:
    [ ] Done                  done:
    [ ] Finish by         finishBy:
    [ ] Author            author:()
    [ ] Tags                tags:()
    [ ] ID                      id:
    [ ] Match either             OR
    [x] ✓ Jane Austen      author-1
    [ ] ✓ Emily Brontë     author-2
  `)
})

it('lists filters for narrowing the picker results first, with the first result highlighted', async () => {
  const onPick = vi.fn()
  const editor = await makeEditor('sta|', fields, { picker: { items: authors, onPick } })
  expect(editor.snapshot()).toMatchInlineSnapshot(`
    sta|

    [ ] Status         status:
    [x] Jane Austen   author-1
    [ ] Emily Brontë  author-2
  `)
  await editor.press('Enter')
  expect(onPick).toHaveBeenCalledWith(authors[0])
  expect(editor.snapshot().content).toBe('|')
  // Choosing one is done: the menu stays closed until the next typing.
  await vi.waitFor(() => expect(completionStatus(editor.view.state)).toBe(null))
  await new Promise(resolve => setTimeout(resolve, 100))
  expect(editor.view.dom.querySelector('.cm-tooltip-autocomplete')).toBe(null)
  await editor.type('e')
  await vi.waitFor(() =>
    expect(editor.view.dom.querySelector('.cm-tooltip-autocomplete')).not.toBe(null)
  )
})
