import { act, type ComponentProps } from 'react'
import { createRoot } from 'react-dom/client'
import { EditorSelection } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import { completionStatus, startCompletion } from '@codemirror/autocomplete'
import { afterEach, beforeEach, expect, vi, type Mock } from 'vitest'
import { CodeMirrorEditor } from '../CodeMirrorEditor.tsx'
import type { ExpressionField } from '../types.ts'

type AutocompleteResult = { label: string; detail: string; selected: boolean }
class EditorSnapshot {
  constructor(
    readonly content: string,
    readonly autocomplete: AutocompleteResult[],
    readonly backward = false
  ) {}
}
expect.addSnapshotSerializer({
  test: value => value instanceof EditorSnapshot,
  serialize(value) {
    const snapshot = value as EditorSnapshot
    const width = Math.max(0, ...snapshot.autocomplete.map(item => item.label.length))
    const detailWidth = Math.max(0, ...snapshot.autocomplete.map(item => item.detail.length))
    const menu = snapshot.autocomplete.length
      ? snapshot.autocomplete
          .map(
            item =>
              `[${item.selected ? 'x' : ' '}] ${item.detail ? item.label.padEnd(width) + '  ' + item.detail.padStart(detailWidth) : item.label}`
          )
          .join('\n')
      : '(no completions)'
    return `${snapshot.content}${snapshot.backward ? '\n(selection is backward)' : ''}\n\n${menu}`
  },
})
// CodeMirror measures DOM ranges during animation frames. jsdom does not lay
// them out; return the same empty geometry as its ordinary element APIs.
Object.defineProperties(Range.prototype, {
  getClientRects: { configurable: true, value: () => [] },
  getBoundingClientRect: { configurable: true, value: () => document.body.getBoundingClientRect() },
})
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  // jsdom has no canvas/layout; spacing and line-breaking have their own tests.
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
})
const cleanups: (() => void)[] = []
afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

// One pipe marks a caret; two pipes mark the selected range.
export function parseContent(content: string) {
  const pieces = content.split('|')
  if (pieces.length < 2 || pieces.length > 3)
    throw new Error('Use | for a cursor or |text| for a selection.')
  return {
    source: pieces.join(''),
    anchor: pieces[0].length,
    head: pieces.length === 3 ? pieces[0].length + pieces[1].length : pieces[0].length,
  }
}

export async function makeEditor(
  content: string,
  fields: ExpressionField[],
  options: Partial<ComponentProps<typeof CodeMirrorEditor>> = {}
) {
  const { source, anchor, head } = parseContent(content)
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  const editorRef: { current: EditorView | null } = { current: null }
  const applied: Mock<(source?: string) => void> = vi.fn()
  function render() {
    root.render(
      <CodeMirrorEditor
        value={source}
        fields={fields}
        labels={new Map()}
        importFilter={async () => undefined}
        search={async () => []}
        onReference={() => {}}
        onChange={() => {}}
        onDateContext={() => {}}
        onFocus={() => {}}
        onApply={applied}
        onEscape={() => {}}
        editorRef={editorRef}
        {...options}
      />
    )
  }
  await act(async () => render())
  const view = editorRef.current!
  cleanups.push(() => {
    act(() => root.unmount())
    host.remove()
  })
  view.dispatch({ selection: EditorSelection.range(anchor, head) })
  view.focus()
  startCompletion(view)
  async function settle() {
    await Promise.resolve()
    await vi.waitFor(() => expect(completionStatus(view.state)).not.toBe('pending'))
    // Selection changes are queued by the editor after completion activates.
    await Promise.resolve()
  }
  await settle()
  return {
    view,
    applied,
    async blur() {
      view.contentDOM.blur()
      await settle()
    },
    async update(next: Partial<ComponentProps<typeof CodeMirrorEditor>>) {
      options = { ...options, ...next }
      await act(async () => render())
      await settle()
    },
    async type(text: string) {
      for (const character of text) {
        const { from, to } = view.state.selection.main
        const insert = () =>
          view.state.update({
            changes: { from, to, insert: character },
            selection: { anchor: from + character.length },
            userEvent: 'input.type',
          })
        const handled = view.state
          .facet(EditorView.inputHandler)
          .some(handler => handler(view, from, to, character, insert))
        if (!handled) view.dispatch(insert())
      }
      await settle()
    },
    async shift(held: boolean) {
      view.contentDOM.dispatchEvent(
        new KeyboardEvent(held ? 'keydown' : 'keyup', {
          key: 'Shift',
          code: 'ShiftLeft',
          shiftKey: held,
          bubbles: true,
        })
      )
      await settle()
    },
    async press(key: string, options: { shift?: boolean; alt?: boolean; code?: string } = {}) {
      const event = {
        key,
        code: options.code ?? (key.length === 1 ? `Key${key.toUpperCase()}` : key),
        shiftKey: options.shift ?? false,
        altKey: options.alt ?? false,
        bubbles: true,
        cancelable: true,
      }
      view.contentDOM.dispatchEvent(new KeyboardEvent('keydown', event))
      await settle()
      view.contentDOM.dispatchEvent(new KeyboardEvent('keyup', event))
      await settle()
    },
    async choose(label: string) {
      const options = Array.from(view.dom.querySelectorAll('[role=option]'))
      const option = options.find(option => visibleLabel(option) === label)
      if (!option) throw new Error(`No completion ${JSON.stringify(label)}`)
      option.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }))
      option.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
      await settle()
    },
    snapshot() {
      const source = view.state.doc.toString()
      const selection = view.state.selection.main
      const content =
        source.slice(0, selection.from) +
        '|' +
        source.slice(selection.from, selection.to) +
        (selection.empty ? '' : '|') +
        source.slice(selection.to)
      const autocomplete = Array.from(view.dom.querySelectorAll('[role=option]')).map(option => {
        return {
          label: visibleLabel(option),
          detail: visibleText(option.querySelector('.cm-completionDetail')),
          selected: option.getAttribute('aria-selected') === 'true',
        }
      })
      return new EditorSnapshot(content, autocomplete, selection.anchor > selection.head)
    },
  }
}

// Text of the parts that are shown, for elements that swap while Shift is held.
function visibleText(element: Element | null) {
  if (!element) return ''
  if (!element.querySelector('.cm-filter-completion-positive')) return element.textContent ?? ''
  return Array.from(element.children)
    .filter(child => getComputedStyle(child).display !== 'none')
    .map(child => child.textContent)
    .join('')
}

function visibleLabel(option: Element) {
  const label = option.querySelector('.cm-filter-completion-label')!
  return Array.from(label.children)
    .filter(child => getComputedStyle(child).display !== 'none')
    .map(child =>
      // A select option's check: ✓ when selected, its space otherwise.
      child instanceof HTMLElement && child.dataset.checked
        ? child.dataset.checked === 'true'
          ? '✓ '
          : '  '
        : child.textContent
    )
    .join('')
}
