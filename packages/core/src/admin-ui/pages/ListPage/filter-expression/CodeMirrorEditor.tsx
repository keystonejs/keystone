import { useEffect, useRef } from 'react'
import {
  ChangeSet,
  EditorSelection,
  EditorState,
  Prec,
  StateEffect,
  Transaction,
} from '@codemirror/state'
import {
  Decoration,
  EditorView,
  keymap,
  placeholder,
  ViewPlugin,
  WidgetType,
  type DecorationSet,
  type ViewUpdate,
} from '@codemirror/view'
import {
  autocompletion,
  closeCompletion,
  completionKeymap,
  completionStatus,
  currentCompletions,
  selectedCompletionIndex,
  setSelectedCompletion,
  moveCompletionSelection,
  startCompletion,
  acceptCompletion,
  type CompletionContext,
  type Completion,
  type CompletionResult,
} from '@codemirror/autocomplete'
import { ensureSyntaxTree } from '@codemirror/language'
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands'
import { tokenSchema, transition } from '@keystar/ui/style'
import { filterLanguage, rememberSyntax } from './syntax.ts'
import { hoistSearchText, lineBreakEdits, whitespaceEdits, withoutSearchText } from './format.ts'
import { itemText, resolveCursor, type DateContext } from './cursor.ts'
import {
  completionEdit,
  finishPicking,
  formatValue,
  idPicking,
  pickToggle,
  prefixMatchesField,
  suggestionsForContext,
  withTrailingSpace,
  type Suggestion,
} from './language.ts'
import {
  compileQuery,
  queryHighlights,
  queryReferences,
  elementAt,
  selectionTarget,
  selectionWrapEdit,
  toggleNegationAt,
} from './query.ts'
import { isFilterObject } from './json-filter.ts'
import { canPasteFilter, pairBackspace, pasteIntoString, smartInput } from './editing.ts'
import type { ExpressionField } from './types.ts'

export type RelatedItem = { id: string; label: string }
export type EditorDateContext = DateContext & {
  x: number
  y: number
  choose: (values: string[], close?: boolean) => void
}
const refresh = StateEffect.define<null>()
// Keystar's checkIcon, as the Columns menu shows it for selected items.
function checkIcon() {
  const ns = 'http://www.w3.org/2000/svg'
  const svg = document.createElementNS(ns, 'svg')
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.setAttribute('fill', 'none')
  svg.setAttribute('stroke-width', '2')
  svg.setAttribute('stroke-linecap', 'round')
  svg.setAttribute('stroke-linejoin', 'round')
  const path = document.createElementNS(ns, 'path')
  path.setAttribute('d', 'M20 6 9 17l-5-5')
  svg.appendChild(path)
  return svg
}
const refreshItems = StateEffect.define<null>()

class ReferenceWidget extends WidgetType {
  constructor(
    readonly label: string,
    readonly reference: string,
    readonly from: number,
    readonly to: number,
    readonly href?: string
  ) {
    super()
  }
  eq(other: ReferenceWidget) {
    return (
      other.label === this.label &&
      other.reference === this.reference &&
      other.from === this.from &&
      other.to === this.to &&
      other.href === this.href
    )
  }
  toDOM(view: EditorView) {
    const chip = document.createElement('span')
    chip.className = 'cm-filter-reference'
    chip.textContent = this.label
    chip.title = this.reference + ' · Click to edit or replace'
    chip.setAttribute('aria-label', `${this.label}, ${this.reference}`)
    chip.addEventListener('mousedown', event => {
      if ((event.target as HTMLElement).closest('a')) return
      event.preventDefault()
      view.dispatch({ selection: EditorSelection.range(this.from, this.to) })
      view.focus()
      startCompletion(view)
    })
    if (this.href) {
      const open = document.createElement('a')
      open.href = this.href
      open.target = '_blank'
      open.rel = 'noopener noreferrer'
      open.textContent = '↗'
      open.title = `Open ${this.label} in a new tab`
      open.setAttribute('aria-label', `Open ${this.label} in a new tab`)
      chip.appendChild(open)
    }
    return chip
  }
  ignoreEvent() {
    return true
  }
}

type Option = Suggestion & { item?: RelatedItem; field?: ExpressionField; section?: string }

export function CodeMirrorEditor(props: {
  value: string
  autoFocus?: boolean
  applyOnBlur?: boolean
  inputLabel?: string
  inputPlaceholder?: string
  isDisabled?: boolean
  picker?: {
    items: RelatedItem[]
    selection?: 'one' | 'many'
    // Ids already chosen: with selection 'many', results are a set to tick.
    selected?: string[]
    onPick(item: RelatedItem): void
    onLoadMore?: () => void
  }
  importFilter: (value: Record<string, unknown>) => Promise<string | undefined>
  fields: ExpressionField[]
  // Item labels by `listKey:id`; null for items that are missing or inaccessible.
  labels: ReadonlyMap<string, string | null>
  search: (field: ExpressionField, term: string) => Promise<RelatedItem[]>
  onReference: (listKey: string, item: RelatedItem) => void
  onChange: (value: string) => void
  onDateContext: (context: EditorDateContext | null) => void
  onFocus: (focused: boolean) => void
  onApply: (source?: string) => void
  onEscape: () => void
  editorRef: { current: EditorView | null }
}) {
  const host = useRef<HTMLDivElement>(null)
  const current = useRef(props)
  current.current = props
  useEffect(() => {
    let alive = true
    let completionDismissed = false
    // Whether the person moved through the completions with the arrow keys.
    let navigated = false
    let pendingPaste: Promise<unknown> | undefined
    let shiftHeld = false
    function setShift(view: EditorView, held: boolean) {
      shiftHeld = held
      view.dom.classList.toggle('cm-filter-shift', held)
    }
    let lastPickerItems: RelatedItem[] = []
    const negativeDetails = new WeakMap<Completion, string>()
    // Select options that toggle, and whether each is in the value list.
    const checkedOptions = new WeakMap<Completion, boolean>()
    // The select option just toggled, for the source it produced.
    let toggled: { source: string; label: string } | undefined
    // While the mouse selects, pills keep their place: turning one into its
    // (often much longer) text mid-drag would move the text under the pointer.
    let pointerSelecting = false
    // Exclude forms shown while Shift is held: the label and the inserted text.
    const negativeLabels = new WeakMap<Completion, { label: string; detail: string }>()
    const itemOptions = new WeakSet<Completion>()

    const mac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform)
    // Keyboard affordances that are otherwise invisible, shown as a footer on the
    // completion popup and limited to what applies to the current options.
    function updateHints(view: EditorView) {
      const tooltip = view.dom.querySelector('.cm-tooltip-autocomplete')
      if (!tooltip) return
      const options = currentCompletions(view.state)
      const selected = selectedCompletionIndex(view.state)
      // Select options toggle, and space finishes the filter.
      const toggling = options.some(option => checkedOptions.has(option))
      const picking = !!idPicking(
        view.state.doc.toString(),
        view.state.selection.main.head,
        current.current.fields
      )
      // A hint with `swap` reserves the width of its other word too, so the
      // menu doesn't change size when the shortcut flips it.
      const swapped: { text: string; word: string; swap: string }[] = []
      const hints = [
        selected === null
          ? '↵ apply'
          : checkedOptions.has(options[selected])
            ? '↵ toggle'
            : '↵ choose',
        '↑↓ move',
        // Select values finish with space; picked items with Escape.
        ...(toggling && !picking && !current.current.picker ? ['space done'] : []),
      ]
      const shiftExcludes = options.some(option => negativeLabels.has(option))
      if (shiftExcludes) hints.push('⇧ exclude')
      const { from, to } = view.state.selection.main
      const alt = mac ? '⌥' : 'Alt+'
      const source = view.state.doc.toString()
      if (from !== to) {
        if (selectionTarget(source, from, to)) {
          swapped.push({ text: `${alt}⇧N exclude`, word: 'exclude', swap: 'include' })
          hints.push(`${alt}⇧N exclude`, `${alt}⇧G group`)
        }
      } else {
        // The caret's element can be excluded, or included again, in place. When
        // Shift already excludes the chosen suggestion, that is the hint shown.
        const element = elementAt(source, from)
        if (element?.name === 'Negation') {
          swapped.push({ text: `${alt}⇧N include`, word: 'include', swap: 'exclude' })
          hints.push(`${alt}⇧N include`)
        } else if (element && !shiftExcludes) {
          swapped.push({ text: `${alt}⇧N exclude`, word: 'exclude', swap: 'include' })
          hints.push(`${alt}⇧N exclude`)
        }
      }
      hints.push(toggling && picking ? 'esc done' : 'esc close')
      const text = hints.join('   ')
      if (tooltip.getAttribute('data-hints') === text) return
      tooltip.setAttribute('data-hints', text)
      let footer = tooltip.querySelector(':scope > .cm-filter-completion-hints')
      if (!footer) {
        footer = document.createElement('div')
        footer.className = 'cm-filter-completion-hints'
        footer.setAttribute('aria-hidden', 'true')
        tooltip.appendChild(footer)
      }
      footer.replaceChildren(
        ...hints.map(hint => {
          const span = document.createElement('span')
          const swap = swapped.find(item => item.text === hint)
          if (!swap) {
            span.textContent = hint
            return span
          }
          span.append(hint.slice(0, -swap.word.length))
          // Both words in one grid cell: the wider sets the width, and only
          // the current one shows.
          const words = document.createElement('span')
          words.className = 'cm-filter-completion-hint-swap'
          const shown = document.createElement('span')
          shown.textContent = swap.word
          const reserved = document.createElement('span')
          reserved.textContent = swap.swap
          reserved.className = 'cm-filter-completion-hint-reserved'
          words.append(shown, reserved)
          span.append(words)
          return span
        })
      )
    }

    function formattingChanges(view: EditorView, source: string, cursor?: number) {
      const spacing = ChangeSet.of(whitespaceEdits(source, cursor), source.length)
      const normalized = spacing.apply(EditorState.create({ doc: source }).doc).toString()
      const style = getComputedStyle(view.contentDOM)
      const canvas = document.createElement('canvas').getContext('2d')
      if (!canvas) return spacing
      canvas.font = style.font
      const width =
        view.contentDOM.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)
      const breaks = ChangeSet.of(
        lineBreakEdits(normalized, width, text => canvas.measureText(text).width),
        normalized.length
      )
      return spacing.compose(breaks)
    }

    function apply(view: EditorView, option: Option) {
      if (option.dismiss) {
        completionDismissed = true
        closeCompletion(view)
        return
      }
      if (option.item && option.field?.relationship)
        current.current.onReference(option.field.relationship.listKey, option.item)
      const edit = completionEdit(view.state.doc.toString(), option, shiftHeld)
      // A toggled select option stays highlighted, to toggle again or move on.
      toggled =
        option.checked === undefined
          ? undefined
          : {
              source:
                view.state.doc.toString().slice(0, edit.from) +
                edit.insert +
                view.state.doc.toString().slice(edit.to),
              label: option.label,
            }
      view.dispatch({
        changes: { from: edit.from, to: edit.to, insert: edit.insert },
        selection: { anchor: edit.anchor },
        // A toggle keeps the menu up until its new results replace it, rather
        // than closing and reopening it (as with the exclude shortcut).
        userEvent: toggled ? 'input.type' : 'input.complete',
      })
      navigated = false
      completionDismissed = false
      startCompletion(view)
    }

    function toCompletion(option: Option, section?: string): Completion {
      const completion: Completion = {
        label: option.label,
        // Rendered with its exclude form instead when there is one.
        detail: option.negative ? undefined : option.detail,
        section,
        apply: view => apply(view, option),
      }
      if (option.negative)
        negativeLabels.set(completion, {
          label: option.negative.label,
          detail: option.negative.text,
        })
      negativeDetails.set(completion, option.detail)
      if (option.checked !== undefined) checkedOptions.set(completion, option.checked)
      return completion
    }

    async function completions(context: CompletionContext): Promise<CompletionResult | null> {
      if (current.current.isDisabled) return null
      const source = context.state.doc.toString()
      const selection = context.state.selection.main
      const picker = current.current.picker
      const cursor = resolveCursor(
        source,
        selection.empty ? context.pos : selection.from,
        current.current.fields,
        selection
      )
      const editingSigil = !!cursor.entry?.sigil && cursor.cursor < cursor.entry.sigil.to
      const options: Option[] =
        cursor.date && cursor.kind === 'value' && !editingSigil ? [] : suggestionsForContext(cursor)
      // Related items are suggested only when picking: typing in an `id:` value
      // (see idPicking), or with an item pill selected to replace it. Results
      // toggle in and out of the list like select values; Escape finishes.
      const picking = selection.empty
        ? idPicking(source, cursor.cursor, current.current.fields)
        : undefined
      const related = picking
        ? {
            field: picking.field,
            search: picking.search,
            edit: (id: string) => pickToggle(source, picking, id),
          }
        : cursor.reference
          ? {
              ...cursor.reference,
              search: '',
              edit: (id: string) => ({
                from: cursor.reference!.from,
                to: cursor.reference!.to,
                text: formatValue(id),
                finish: true,
              }),
            }
          : undefined
      if (related) {
        let items = await current.current.search(related.field, related.search).catch(() =>
          // Filters around the term that don't compile yet don't narrow it.
          picking && picking.search !== picking.query
            ? current.current.search(related.field, picking.query).catch(() => null)
            : null
        )
        if (context.aborted) return null
        // While the picker's query is unfinished, keep the last results.
        if (picking) items = items ?? lastPickerItems
        items ??= []
        if (picking) lastPickerItems = items
        // Filters and other choices come first, then the matching items.
        const withResults = options.length > 0
        if (picking && withResults) for (const option of options) option.section = 'Filters'
        options.push(
          ...items.map(item => ({
            label: item.label,
            detail: item.id,
            ...related.edit(item.id),
            item,
            field: related.field,
            section: withResults ? 'Results' : undefined,
          }))
        )
      }
      const completions = options.map(option => {
        const completion = toCompletion(option, option.section)
        if (option.item) itemOptions.add(completion)
        return completion
      })
      // The menu sits at the start of the element, `-` included, so it stays put
      // when the element is excluded or included again.
      const anchor = Math.min(
        elementAt(source, cursor.cursor)?.from ?? context.pos,
        ...options.map(option => option.from)
      )
      if (picker && !cursor.term && !cursor.owner) return pickerResult(anchor, completions)
      if (!completions.length) return null
      return { from: anchor, filter: false, options: completions }
    }

    // Filters for narrowing the results come first, then the results; the first
    // result is highlighted, so Enter picks it.
    function pickerResult(from: number, syntax: Completion[]): CompletionResult {
      const picker = current.current.picker!
      // With several to choose, results toggle like select values: Enter adds
      // or removes one, the search words that found it go (the filters stay, to
      // narrow the next), and the menu stays open. Choosing one clears the query.
      const many = picker.selection === 'many'
      const items: Completion[] = picker.items.map(item => {
        const completion: Completion = {
          label: item.label,
          detail: item.id,
          section: syntax.length ? { name: 'Results', rank: 1 } : undefined,
          apply(view: EditorView) {
            const next = many ? withoutSearchText(view.state.doc.toString()) : ''
            toggled = many ? { source: next, label: item.label } : undefined
            view.dispatch({
              changes: { from: 0, to: view.state.doc.length, insert: next },
              selection: { anchor: next.length },
              userEvent: many ? 'input.type' : 'input.complete',
            })
            picker.onPick(item)
            if (many) startCompletion(view)
            else {
              // Choosing one is done: the menu stays closed (the edit above
              // would otherwise reopen it) until the next typing or click.
              completionDismissed = true
              closeCompletion(view)
            }
          },
        }
        if (many) checkedOptions.set(completion, picker.selected?.includes(item.id) ?? false)
        itemOptions.add(completion)
        return completion
      })
      if (picker.onLoadMore)
        items.push({
          label: 'Load more…',
          section: syntax.length ? { name: 'Results', rank: 1 } : undefined,
          apply() {
            picker.onLoadMore?.()
          },
        })
      const filters = syntax.map(option => ({ ...option, section: { name: 'Filters', rank: 0 } }))
      for (const [i, option] of filters.entries()) {
        const negative = negativeLabels.get(syntax[i])
        if (negative) negativeLabels.set(option, negative)
        const detail = negativeDetails.get(syntax[i])
        if (detail !== undefined) negativeDetails.set(option, detail)
      }
      return { from, filter: false, options: [...filters, ...items] }
    }

    // Which completion Enter takes. In a picker the first result; otherwise the
    // first option when a value is required, an item is being picked with `#`, or
    // the typed text begins a field or value name. Else none, so Enter applies.
    function chooseSelection(view: EditorView) {
      if (completionStatus(view.state) !== 'active' || navigated) return
      const source = view.state.doc.toString()
      const { head } = view.state.selection.main
      const options = currentCompletions(view.state)
      const selected = selectedCompletionIndex(view.state)
      const cursor = resolveCursor(source, head, current.current.fields)
      let desired: number | null = null
      const again =
        toggled?.source === source
          ? options.findIndex(option => option.label === toggled!.label)
          : -1
      // The select option for the entry the caret is on, as the multiple
      // selection's current item.
      const under =
        cursor.kind === 'value' && cursor.field?.kind === 'select' && cursor.item
          ? itemText(source, cursor.item).toLowerCase()
          : undefined
      const onItem =
        under === undefined
          ? -1
          : options.findIndex(
              option =>
                checkedOptions.has(option) &&
                (option.label.toLowerCase() === under ||
                  negativeDetails.get(option)?.toLowerCase() === under)
            )
      const firstItem = options.findIndex(option => itemOptions.has(option))
      if (again >= 0) desired = again
      else if (onItem >= 0) desired = onItem
      else if (cursor.required && cursor.field?.relationship)
        desired = firstItem >= 0 ? firstItem : 0
      else if (cursor.required) desired = 0
      else if (
        (current.current.picker && !cursor.term && !cursor.owner) ||
        idPicking(source, head, current.current.fields)
      )
        desired = firstItem >= 0 ? firstItem : null
      else if ((cursor.kind === 'element' || cursor.kind === 'key') && prefixMatchesField(cursor))
        desired = 0
      else if (cursor.kind === 'value' && cursor.prefix && !cursor.field?.relationship) {
        // A relationship value is a search in its own right, so Enter applies it.
        const first = options[0]
        const typed = source.slice(cursor.from, cursor.to)
        if (
          first &&
          first.label.toLowerCase().startsWith(cursor.prefix.replace(/^"/, '').toLowerCase()) &&
          typed !== first.label
        )
          desired = 0
      }
      if (desired !== null && selected !== desired)
        view.dispatch({ effects: setSelectedCompletion(desired) })
      else if (desired === null && selected !== null)
        view.dispatch({ effects: setSelectedCompletion(-1) })
    }

    function insertExpression(view: EditorView, from: number, to: number, expression: string) {
      const source = view.state.doc.toString()
      const before = from > 0 && !/\s/.test(source[from - 1]) ? ' ' : ''
      const insert = before + expression + ' '
      view.dispatch({
        changes: { from, to, insert },
        selection: { anchor: from + insert.length },
        userEvent: 'input.paste',
      })
    }

    function chooseDate(view: EditorView, values: string[], close = true) {
      const source = view.state.doc.toString()
      const cursor = resolveCursor(source, view.state.selection.main.head, current.current.fields)
      const date = cursor.date
      if (!date) return
      const [first, last] = values.map(formatValue)
      const insert = !last || last === first ? first : `${first}..${last}`
      let change = insert
      let anchor = date.from + insert.length
      if (close) {
        if (source[date.to] !== ' ') change += ' '
        anchor = date.from + insert.length + 1
      }
      view.dispatch({
        changes: { from: date.from, to: date.to, insert: change },
        selection: { anchor: close ? anchor : date.from + insert.length },
        userEvent: 'input.complete',
      })
      if (close) {
        view.focus()
        startCompletion(view)
      }
    }

    // A pill turns back into its text while a selection overlaps it, or the
    // caret is in or at it (as when typing a search for an item).
    const overlaps = (range: { from: number; to: number }, ref: { from: number; to: number }) =>
      range.from === range.to
        ? ref.from <= range.from && range.from <= ref.to
        : range.from < ref.to && range.to > ref.from
    const selected = (view: EditorView) =>
      queryReferences(view.state.doc.toString(), current.current.fields)
        .filter(ref => view.state.selection.ranges.some(range => overlaps(range, ref)))
        .map(ref => ref.from)
        .join()
    const decorations = ViewPlugin.fromClass(
      class {
        decorations: DecorationSet
        atoms: DecorationSet
        selected = ''
        constructor(view: EditorView) {
          const result = this.build(view)
          this.decorations = result.decorations
          this.atoms = result.atoms
        }
        update(update: ViewUpdate) {
          if (
            update.docChanged ||
            update.transactions.some(tr => tr.effects.some(effect => effect.is(refresh))) ||
            (update.selectionSet && !pointerSelecting && selected(update.view) !== this.selected)
          ) {
            const result = this.build(update.view)
            this.decorations = result.decorations
            this.atoms = result.atoms
          }
        }
        build(view: EditorView) {
          const source = view.state.doc.toString()
          const tree = ensureSyntaxTree(view.state, view.state.doc.length, 50)
          if (tree) rememberSyntax(source, tree)
          const fields = current.current.fields
          // References become chips once their item has been looked up: its
          // label, or "Unknown author" when it is missing or inaccessible.
          const labels = current.current.labels
          this.selected = pointerSelecting ? '' : selected(view)
          const ranges = pointerSelecting ? [] : view.state.selection.ranges
          const references = queryReferences(source, fields).filter(
            ref =>
              labels.has(`${ref.listKey}:${ref.id}`) && !ranges.some(range => overlaps(range, ref))
          )
          const widgets = references.map(ref =>
            Decoration.replace({
              widget: new ReferenceWidget(
                labels.get(`${ref.listKey}:${ref.id}`) ??
                  `Unknown ${ref.field.label.toLowerCase()}`,
                source.slice(ref.from, ref.to),
                ref.from,
                ref.to,
                ref.field.relationship?.path
                  ? `/${ref.field.relationship.path}/${encodeURIComponent(ref.id)}`
                  : undefined
              ),
            }).range(ref.from, ref.to)
          )
          const marks = queryHighlights(source, fields).flatMap(token => {
            if (references.some(ref => token.start >= ref.from && token.end <= ref.to)) return []
            const role =
              token.role === 'value' &&
              (['true', 'false', 'null'].includes(token.text) || /^-?\d/.test(token.text))
                ? 'literal'
                : token.role
            return [Decoration.mark({ class: `cm-filter-${role}` }).range(token.start, token.end)]
          })
          try {
            compileQuery(source, fields)
          } catch (error: any) {
            const from = Math.max(0, Math.min(error.start ?? 0, source.length - 1))
            const to = Math.min(
              source.length,
              Math.max(error.end === undefined ? from + 1 : error.end, from + 1)
            )
            if (from < to && !references.some(ref => from >= ref.from && to <= ref.to))
              marks.push(
                Decoration.mark({
                  class: 'cm-filter-error',
                  attributes: { title: String(error.message ?? '') },
                }).range(from, to)
              )
          }
          return {
            decorations: Decoration.set([...widgets, ...marks], true),
            atoms: Decoration.set(widgets, true),
          }
        }
      },
      {
        decorations: value => value.decorations,
        provide: plugin =>
          EditorView.atomicRanges.of(view => view.plugin(plugin)?.atoms ?? Decoration.none),
      }
    )

    const typedKey = (key: string) => ({
      key,
      run(view: EditorView) {
        const { from, to } = view.state.selection.main
        const edit = smartInput(view.state.doc.toString(), from, to, key, current.current.fields)
        if (!edit) return false
        view.dispatch({
          changes: { from: edit.from, to: edit.to, insert: edit.insert },
          selection: { anchor: edit.anchor },
          userEvent: 'input.type',
        })
        return true
      },
    })

    const view = new EditorView({
      parent: host.current!,
      state: EditorState.create({
        doc: current.current.value,
        extensions: [
          filterLanguage,
          EditorView.editorAttributes.of({
            class: current.current.picker?.selection ? 'cm-relationship-select' : '',
          }),
          history(),
          EditorView.lineWrapping,
          EditorView.contentAttributes.of({
            'aria-label': current.current.inputLabel ?? 'Search and filters',
            role: current.current.picker?.selection ? 'combobox' : 'textbox',
            'aria-multiline': 'false',
            'aria-disabled': current.current.isDisabled ? 'true' : 'false',
            spellcheck: 'false',
            autocapitalize: 'off',
          }),
          EditorView.editable.of(!current.current.isDisabled),
          placeholder(current.current.inputPlaceholder ?? 'Search or add a filter…'),
          EditorView.domEventHandlers({
            keydown(event, view) {
              // Shift alone shows the exclude forms; as part of a shortcut it doesn't.
              const plain = !event.altKey && !event.ctrlKey && !event.metaKey
              if (event.key === 'Shift') setShift(view, plain)
              else if (!plain) setShift(view, false)
              if (!event.altKey || !event.shiftKey || event.ctrlKey || event.metaKey) return false
              if (event.code !== 'KeyG' && event.code !== 'KeyN') return false
              // Option+Shift produces symbols on macOS; use the physical key.
              const handled = wrap(view, event.code === 'KeyN')
              if (handled) event.preventDefault()
              return handled
            },
            keyup(event, view) {
              if (event.key === 'Shift') setShift(view, false)
              return false
            },
            paste(event, view) {
              const text = event.clipboardData?.getData('text/plain')
              if (!text) return false
              const { from, to } = view.state.selection.main
              const intoString = pasteIntoString(
                view.state.doc.toString(),
                from,
                to,
                text,
                current.current.fields
              )
              if (intoString) {
                event.preventDefault()
                view.dispatch({
                  changes: { from: intoString.from, to: intoString.to, insert: intoString.insert },
                  selection: { anchor: intoString.anchor },
                  userEvent: 'input.paste',
                })
                return true
              }
              if (!canPasteFilter(view.state.doc.toString(), from, current.current.fields))
                return false
              let value: unknown
              try {
                value = JSON.parse(text)
              } catch {
                return false
              }
              if (!isFilterObject(value)) return false
              event.preventDefault()
              const snapshot = view.state.doc.toString()
              pendingPaste = current.current
                .importFilter(value)
                .then(expression => {
                  if (!alive || view.state.doc.toString() !== snapshot) return
                  if (expression) insertExpression(view, from, to, expression)
                  else
                    view.dispatch({
                      changes: { from, to, insert: text },
                      selection: { anchor: from + text.length },
                      userEvent: 'input.paste',
                    })
                })
                .catch(() => {
                  /* Leave the input unchanged when validation is unavailable. */
                })
                .finally(() => {
                  pendingPaste = undefined
                })
              return true
            },
            mousedown(event, view) {
              if ((event.target as HTMLElement).closest('.cm-tooltip')) return
              if (!(event.target as HTMLElement).closest('.cm-filter-reference')) {
                pointerSelecting = true
                const up = () => {
                  window.removeEventListener('mouseup', up)
                  pointerSelecting = false
                  if (alive) view.dispatch({ effects: refresh.of(null) })
                }
                window.addEventListener('mouseup', up)
              }
              navigated = false
              completionDismissed = false
              queueMicrotask(() => {
                if (alive && view.hasFocus) startCompletion(view)
              })
            },
            blur(_event, view) {
              setShift(view, false)
              const finish = () => {
                if (!alive || view.hasFocus) return
                closeCompletion(view)
                if (view.dom.closest('section')?.contains(document.activeElement)) return
                const original = view.state.doc.toString()
                let source = original
                try {
                  compileQuery(original, current.current.fields)
                  source = hoistSearchText(original)
                } catch {
                  /* Invalid drafts are only respaced, never reordered. */
                }
                let changes =
                  source === original
                    ? formattingChanges(view, source)
                    : ChangeSet.of(
                        { from: 0, to: original.length, insert: source },
                        original.length
                      ).compose(formattingChanges(view, source))
                const formatted = changes.apply(view.state.doc).toString()
                const spaced = withTrailingSpace(formatted)
                if (spaced !== formatted)
                  changes = changes.compose(
                    ChangeSet.of(
                      { from: formatted.length, insert: spaced.slice(formatted.length) },
                      formatted.length
                    )
                  )
                if (!changes.empty) view.dispatch({ changes, userEvent: 'input.format' })
                if (current.current.applyOnBlur) {
                  try {
                    compileQuery(spaced, current.current.fields)
                    current.current.onApply(spaced)
                  } catch {
                    /* Keep invalid drafts local. */
                  }
                }
              }
              queueMicrotask(() => {
                if (pendingPaste) pendingPaste.then(finish)
                else finish()
              })
            },
          }),
          autocompletion({
            override: [completions],
            activateOnTyping: true,
            selectOnOpen: false,
            interactionDelay: 0,
            activateOnTypingDelay: 50,
            icons: false,
            addToOptions: [
              {
                position: 50,
                render(completion) {
                  const wrapper = document.createElement('span')
                  wrapper.className = 'cm-filter-completion-label'
                  // Like a multiple-selection menu (the Columns menu): a check at
                  // the start of selected options, and its space on the others.
                  const checked = checkedOptions.get(completion)
                  if (checked !== undefined) {
                    const box = document.createElement('span')
                    box.className = 'cm-filter-completion-check'
                    box.dataset.checked = String(checked)
                    box.setAttribute('aria-hidden', 'true')
                    if (checked) box.appendChild(checkIcon())
                    wrapper.appendChild(box)
                  }
                  const positive = document.createElement('span')
                  positive.textContent = completion.displayLabel ?? completion.label
                  wrapper.appendChild(positive)
                  const negative = negativeLabels.get(completion)
                  if (negative) {
                    wrapper.classList.add('cm-filter-completion-switch')
                    positive.className = 'cm-filter-completion-positive'
                    const alternate = document.createElement('span')
                    alternate.className = 'cm-filter-completion-negative'
                    alternate.textContent = negative.label
                    wrapper.appendChild(alternate)
                  }
                  return wrapper
                },
              },
              {
                // The inserted text, swapping to its `-` form while Shift is held.
                position: 80,
                render(completion) {
                  const negative = negativeLabels.get(completion)
                  if (!negative) return null
                  const detail = document.createElement('span')
                  detail.className = 'cm-completionDetail cm-filter-completion-switch'
                  const positive = document.createElement('span')
                  positive.className = 'cm-filter-completion-positive'
                  positive.textContent = negativeDetails.get(completion) ?? ''
                  const alternate = document.createElement('span')
                  alternate.className = 'cm-filter-completion-negative'
                  alternate.textContent = negative.detail
                  detail.append(positive, alternate)
                  return detail
                },
              },
            ],
            defaultKeymap: false,
          }),
          Prec.highest(
            keymap.of([
              {
                key: 'Mod-Enter',
                run: view => {
                  const run = () => alive && current.current.onApply(view.state.doc.toString())
                  if (pendingPaste) pendingPaste.then(run)
                  else run()
                  return true
                },
              },
              {
                key: 'Escape',
                run: view => {
                  // After picking items, Escape finishes the list.
                  const source = view.state.doc.toString()
                  const picking = idPicking(
                    source,
                    view.state.selection.main.head,
                    current.current.fields
                  )
                  const finish = picking && finishPicking(source, picking)
                  if (finish) {
                    closeCompletion(view)
                    view.dispatch({
                      changes: { from: finish.from, to: finish.to, insert: finish.insert },
                      selection: { anchor: finish.anchor },
                      userEvent: 'input.complete',
                    })
                    return true
                  }
                  navigated = false
                  completionDismissed = true
                  current.current.onEscape()
                  return closeCompletion(view)
                },
              },
              ...['"', '(', ')', ','].map(typedKey),
              {
                key: 'Backspace',
                run(view) {
                  const selection = view.state.selection.main
                  if (!selection.empty) return false
                  const edit = pairBackspace(view.state.doc.toString(), selection.from)
                  if (!edit) return false
                  view.dispatch({
                    changes: { from: edit.from, to: edit.to, insert: edit.insert },
                    selection: { anchor: edit.anchor },
                    userEvent: 'delete.backward',
                  })
                  return true
                },
              },
              ...['ArrowDown', 'ArrowUp', 'PageDown', 'PageUp'].map(key => ({
                key,
                run(view: EditorView) {
                  if (completionStatus(view.state) === null) return false
                  navigated = true
                  return moveCompletionSelection(
                    key === 'ArrowDown' || key === 'PageDown',
                    key.startsWith('Page') ? 'page' : 'option'
                  )(view)
                },
              })),
              ...completionKeymap.filter(
                binding =>
                  !['Enter', 'Tab', 'ArrowDown', 'ArrowUp', 'PageDown', 'PageUp'].includes(
                    binding.key ?? ''
                  )
              ),
              ...['Enter', 'Shift-Enter'].map(key => ({
                key,
                run: (view: EditorView) => {
                  if (pendingPaste) {
                    pendingPaste.then(() => {
                      if (!alive) return
                      completionDismissed = true
                      closeCompletion(view)
                      current.current.onApply(view.state.doc.toString())
                    })
                    return true
                  }
                  if (
                    completionStatus(view.state) === 'active' &&
                    selectedCompletionIndex(view.state) !== null
                  ) {
                    acceptCompletion(view)
                    return true
                  }
                  navigated = false
                  completionDismissed = true
                  closeCompletion(view)
                  current.current.onApply(view.state.doc.toString())
                  return true
                },
              })),
            ])
          ),
          keymap.of([...defaultKeymap, ...historyKeymap]),
          EditorView.inputHandler.of((view, from, to, text) => {
            const edit = smartInput(
              view.state.doc.toString(),
              from,
              to,
              text,
              current.current.fields
            )
            if (edit) {
              view.dispatch({
                changes: { from: edit.from, to: edit.to, insert: edit.insert },
                selection: { anchor: edit.anchor },
                userEvent: 'input.type',
              })
              return true
            }
            if (!/[\r\n]/.test(text)) return false
            const insert = text.replace(/[\r\n]+/g, ' ')
            view.dispatch({
              changes: { from, to, insert },
              selection: { anchor: from + insert.length },
              userEvent: 'input.type',
            })
            return true
          }),
          // CodeMirror closes the completions on any cursor-only move, and the
          // listener below reopens them a moment later, so the menu flashes.
          // Caret moves while the menu is open (or refreshing) count as typing:
          // CodeMirror keeps the menu up while it asks for the completions at the
          // new spot. Only caret moves from the keyboard: selections, and the
          // pointer (which tracks its own events while dragging), are left alone.
          EditorState.transactionFilter.of(tr => {
            if (
              !tr.selection ||
              !tr.changes.empty ||
              tr.isUserEvent('input') ||
              tr.isUserEvent('select.pointer') ||
              !tr.startState.selection.main.empty ||
              !tr.selection.ranges.every(range => range.empty) ||
              completionStatus(tr.startState) === null
            ) {
              return tr
            }
            const addToHistory = tr.annotation(Transaction.addToHistory)
            return {
              selection: tr.selection,
              effects: tr.effects,
              scrollIntoView: tr.scrollIntoView,
              userEvent: 'input.type',
              annotations:
                addToHistory === undefined ? [] : [Transaction.addToHistory.of(addToHistory)],
            }
          }),
          decorations,
          EditorView.updateListener.of(update => {
            if (update.docChanged) {
              navigated = false
              completionDismissed = false
              current.current.onChange(update.state.doc.toString())
            }
            if (update.selectionSet && !update.docChanged) {
              completionDismissed = false
              // Moving the caret picks the highlighted option afresh, from what
              // it is now on.
              navigated = false
              toggled = undefined
            }
            if (update.focusChanged && update.view.hasFocus) {
              navigated = false
              completionDismissed = false
            }
            if (
              update.docChanged ||
              update.selectionSet ||
              update.transactions.some(tr => tr.effects.some(effect => effect.is(refreshItems))) ||
              (update.focusChanged && update.view.hasFocus)
            ) {
              queueMicrotask(() => {
                if (alive && update.view.hasFocus && !completionDismissed)
                  startCompletion(update.view)
              })
            }
            if (completionStatus(update.state) === 'active') {
              queueMicrotask(() => {
                if (!alive) return
                chooseSelection(update.view)
                // Runs again after any selection change chooseSelection dispatched.
                queueMicrotask(() => {
                  if (alive) updateHints(update.view)
                })
              })
            }
            if (
              update.selectionSet ||
              update.docChanged ||
              update.focusChanged ||
              update.geometryChanged
            ) {
              if (update.focusChanged) current.current.onFocus(update.view.hasFocus)
              update.view.requestMeasure({
                read(view) {
                  const source = view.state.doc.toString()
                  const { head } = view.state.selection.main
                  const cursor = resolveCursor(source, head, current.current.fields)
                  const editingSigil =
                    !!cursor.entry?.sigil && cursor.cursor < cursor.entry.sigil.to
                  const date = cursor.kind === 'value' && !editingSigil ? cursor.date : undefined
                  if (!date) return null
                  const bounds = view.dom.getBoundingClientRect()
                  // Without layout (or off-screen) the picker sits under the bar.
                  const coords = view.coordsAtPos(head) ?? {
                    left: bounds.left,
                    bottom: bounds.bottom,
                  }
                  return {
                    ...date,
                    choose: (values: string[], close?: boolean) => chooseDate(view, values, close),
                    x: Math.max(0, Math.min(bounds.width - 320, coords.left - bounds.left)),
                    y: coords.bottom - bounds.top + 8,
                  }
                },
                write(context) {
                  current.current.onDateContext(context)
                },
              })
            }
          }),
          EditorView.theme({
            // The frame matches keystar's text fields: border, hover, and the
            // focus ring (the focused border colour plus a 1px ring, no outline).
            '&': {
              minHeight: tokenSchema.size.element.regular,
              maxHeight: '120px',
              fontSize: tokenSchema.typography.text.regular.size,
              color: tokenSchema.color.foreground.neutral,
              backgroundColor: tokenSchema.color.background.canvas,
              border: `${tokenSchema.size.border.regular} solid ${tokenSchema.color.alias.borderIdle}`,
              borderRadius: tokenSchema.size.radius.regular,
              transition: transition(['border-color', 'box-shadow']),
            },
            '&:hover': { borderColor: tokenSchema.color.alias.borderHovered },
            '&.cm-focused': {
              outline: 'none',
              borderColor: tokenSchema.color.alias.borderFocused,
              boxShadow: `0 0 0 1px ${tokenSchema.color.alias.borderFocused}`,
            },
            '&:has(.cm-content[aria-disabled="true"])': {
              backgroundColor: tokenSchema.color.alias.backgroundDisabled,
              borderColor: 'transparent',
              color: tokenSchema.color.alias.foregroundDisabled,
            },
            '.cm-content': {
              fontFamily: tokenSchema.typography.fontFamily.base,
              paddingBlock: tokenSchema.size.space.small,
              minHeight: '22px',
              caretColor: tokenSchema.color.foreground.neutral,
            },
            '.cm-line': { paddingInline: tokenSchema.size.space.medium },
            '.cm-placeholder': { color: tokenSchema.color.foreground.neutralTertiary },
            '.cm-scroller': { overflow: 'auto', lineHeight: '22px' },
            // Section headings as in keystar's menus.
            '.cm-completion-section, completion-section': {
              display: 'block',
              paddingBlock: tokenSchema.size.space.regular,
              paddingInline: tokenSchema.size.space.medium,
              color: tokenSchema.color.foreground.neutralSecondary,
              fontSize: tokenSchema.typography.text.small.size,
              fontWeight: tokenSchema.typography.fontWeight.medium,
              textTransform: 'uppercase',
              borderTop: `${tokenSchema.size.border.regular} solid ${tokenSchema.color.border.muted}`,
            },
            '.cm-filter-keyword, .cm-filter-operator': {
              color: 'light-dark(#7541b5, #c4a7ff)',
              fontWeight: '600',
            },
            '.cm-filter-field': { color: tokenSchema.color.foreground.accent, fontWeight: '500' },
            '.cm-filter-literal': { color: 'light-dark(#9a5900, #efbd76)' },
            '.cm-filter-value': { color: tokenSchema.color.foreground.positive },
            '.cm-filter-punctuation': { color: tokenSchema.color.foreground.neutralSecondary },
            '.cm-filter-completion-check': {
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: '0',
              width: tokenSchema.size.icon.medium,
              height: tokenSchema.size.icon.regular,
              marginInlineEnd: tokenSchema.size.space.regular,
              verticalAlign: 'middle',
            },
            '.cm-filter-completion-check svg': {
              width: tokenSchema.size.icon.regular,
              height: tokenSchema.size.icon.regular,
              stroke: tokenSchema.color.alias.foregroundSelected,
            },
            '.cm-filter-error': {
              textDecoration: 'underline wavy',
              textDecorationColor: tokenSchema.color.foreground.critical,
              textUnderlineOffset: '3px',
            },
            '.cm-filter-reference a': {
              color: 'inherit',
              marginLeft: '5px',
              padding: '2px 3px',
              borderRadius: '3px',
              textDecoration: 'none',
            },
            '.cm-filter-reference a:hover': {
              backgroundColor: tokenSchema.color.background.accentEmphasis,
            },
            '.cm-filter-reference': {
              display: 'inline-block',
              padding: '0 6px',
              margin: '0 1px',
              borderRadius: '4px',
              background: tokenSchema.color.background.accent,
              color: tokenSchema.color.foreground.accent,
              cursor: 'pointer',
              fontFamily: 'inherit',
              fontSize: '12px',
            },
            // The popover and menu items follow keystar's Popover and ListItem.
            '.cm-tooltip': {
              backgroundColor: tokenSchema.color.background.surface,
              color: tokenSchema.color.alias.foregroundIdle,
              border: `${tokenSchema.size.border.regular} solid ${tokenSchema.color.border.emphasis}`,
              borderRadius: tokenSchema.size.radius.medium,
              filter: `drop-shadow(0 1px 4px ${tokenSchema.color.shadow.regular})`,
            },
            '.cm-tooltip-autocomplete': {
              padding: '0',
              minWidth: '320px',
              maxWidth: 'min(640px, 90vw)',
              fontFamily: tokenSchema.typography.fontFamily.base,
            },
            // CodeMirror re-appends its list when the options change, so the
            // hints footer is ordered last rather than placed last.
            '.cm-tooltip.cm-tooltip-autocomplete': {
              display: 'flex',
              flexDirection: 'column',
            },
            '.cm-filter-completion-hints': {
              order: 1,
              display: 'flex',
              flexWrap: 'wrap',
              columnGap: tokenSchema.size.space.large,
              paddingBlock: tokenSchema.size.space.regular,
              paddingInline: tokenSchema.size.space.medium,
              borderTop: `${tokenSchema.size.border.regular} solid ${tokenSchema.color.border.muted}`,
              color: tokenSchema.color.foreground.neutralTertiary,
              fontSize: tokenSchema.typography.text.small.size,
              lineHeight: '16px',
              whiteSpace: 'nowrap',
              wordSpacing: '2px',
            },
            '.cm-filter-completion-hint-swap': { display: 'inline-grid' },
            '.cm-filter-completion-hint-swap > span': { gridArea: '1 / 1' },
            '.cm-filter-completion-hint-reserved': { visibility: 'hidden' },
            '.cm-tooltip-autocomplete.cm-tooltip-below': { marginTop: '18px' },
            '.cm-tooltip-autocomplete.cm-tooltip-above': { marginTop: '-18px' },
            '.cm-tooltip.cm-tooltip-autocomplete > ul': {
              fontFamily: tokenSchema.typography.fontFamily.base,
              maxHeight: '280px',
              paddingBlock: tokenSchema.size.space.small,
              minWidth: '100%',
            },
            '.cm-tooltip.cm-tooltip-autocomplete > ul > li': {
              position: 'relative',
              marginInline: tokenSchema.size.space.small,
              paddingBlock: tokenSchema.size.space.regular,
              paddingInline: tokenSchema.size.space.regular,
              borderRadius: tokenSchema.size.radius.small,
              display: 'flex',
              alignItems: 'center',
              gap: tokenSchema.size.space.medium,
              color: tokenSchema.color.alias.foregroundIdle,
              cursor: 'default',
              fontSize: tokenSchema.typography.text.regular.size,
              lineHeight: tokenSchema.size.icon.regular,
            },
            '.cm-tooltip.cm-tooltip-autocomplete > ul > li:hover': {
              backgroundColor: tokenSchema.color.alias.backgroundHovered,
              color: tokenSchema.color.alias.foregroundHovered,
            },
            '.cm-tooltip.cm-tooltip-autocomplete > ul > li:active': {
              backgroundColor: tokenSchema.color.alias.backgroundPressed,
              color: tokenSchema.color.alias.foregroundPressed,
            },
            '.cm-completionLabel': { display: 'none' },
            '.cm-filter-completion-negative': { display: 'none' },
            '&.cm-filter-shift .cm-filter-completion-switch .cm-filter-completion-positive': {
              display: 'none',
            },
            '&.cm-filter-shift .cm-filter-completion-negative': { display: 'inline' },
            '.cm-filter-completion-label': {
              fontFamily: tokenSchema.typography.fontFamily.base,
              flexShrink: '0',
            },
            // The highlighted option, like keystar's focused item: its background
            // and an accent bar at the start.
            '.cm-tooltip.cm-tooltip-autocomplete > ul > li[aria-selected]': {
              backgroundColor: tokenSchema.color.alias.backgroundHovered,
              color: tokenSchema.color.alias.foregroundHovered,
            },
            '.cm-tooltip.cm-tooltip-autocomplete > ul > li[aria-selected]::before': {
              content: '""',
              position: 'absolute',
              insetBlock: tokenSchema.size.space.xsmall,
              insetInlineStart: `calc(-1 * ${tokenSchema.size.space.small})`,
              width: tokenSchema.size.space.xsmall,
              borderRadius: tokenSchema.size.space.xsmall,
              backgroundColor: tokenSchema.color.background.accentEmphasis,
            },
            // Like a keystar menu item's keyboard shortcut.
            '.cm-completionDetail': {
              color: tokenSchema.color.foreground.neutralTertiary,
              fontSize: tokenSchema.typography.text.small.size,
              marginLeft: 'auto',
              fontFamily: tokenSchema.typography.fontFamily.code,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              maxWidth: '32ch',
              fontStyle: 'normal',
            },
          }),
        ],
      }),
    })
    current.current.editorRef.current = view
    if (current.current.autoFocus && !current.current.isDisabled) {
      view.focus()
      startCompletion(view)
    }
    return () => {
      alive = false
      view.destroy()
      current.current.editorRef.current = null
    }
  }, [])
  useEffect(() => {
    const view = props.editorRef.current
    if (view && view.state.doc.toString() !== props.value) {
      view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: props.value } })
    }
  }, [props.value, props.editorRef])
  useEffect(() => {
    props.editorRef.current?.dispatch({ effects: refresh.of(null) })
  }, [props.labels, props.fields, props.editorRef])
  useEffect(() => {
    const view = props.editorRef.current
    if (view && props.picker) view.dispatch({ effects: refreshItems.of(null) })
  }, [props.picker?.items, props.picker?.selected, props.editorRef])
  return <div ref={host} />
}

export function wrap(view: EditorView, negate: boolean, selected?: { from: number; to: number }) {
  const selection = selected ?? view.state.selection.main
  if (negate && selection.from === selection.to) {
    const toggle = toggleNegationAt(view.state.doc.toString(), selection.from)
    if (!toggle) return false
    // As typing, so the open completions stay up while they refresh.
    view.dispatch({
      changes: toggle.change,
      selection: { anchor: toggle.anchor },
      userEvent: 'input.type',
    })
    view.focus()
    return true
  }
  const edit = selectionWrapEdit(view.state.doc.toString(), selection.from, selection.to, negate)
  if (!edit) return false
  view.dispatch({
    changes: edit,
    selection: EditorSelection.range(edit.from, edit.from + edit.insert.length),
    scrollIntoView: true,
    userEvent: 'input.type',
  })
  view.focus()
  return true
}
