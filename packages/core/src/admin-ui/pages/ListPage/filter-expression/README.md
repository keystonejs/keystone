The list page's search bar takes search words and `key:value` filters together, without brackets:

```
jacket repair status:draft,published count:>=3 -label:wip (done:true OR author:null)
```

## Syntax

- **Words are search text.** All words at one level form one search phrase, wherever they appear: `jacket status:draft repair` searches for "jacket repair". Quote text that contains a colon or other syntax: `"re: invoice"`.
- **Any `identifier:` starts a filter.** An unknown field is an error ("There is no re filter…"), never silently a search. Field names are the GraphQL field keys.
- **A filter contains no whitespace.** Value tokens are only produced directly after the token before them (see `tokens.ts`), so `status: draft` is an unfinished filter followed by the word `draft`. Values are bare when they round-trip (`status:draft`) and quoted otherwise (`label:"jacket repair"`).
- **Quoted text has no escapes**, so `\` is just a character. Text containing `"` is quoted Swift-style with `#`s, and ends only at a `"` followed by as many: `label:#"say "hi""#`, `##"a "# b"##`. `#"` can't start a reference or picker, so it doesn't conflict with `#id` or `#(…)`. `strings.ts` reads and writes both forms.
- **Value shapes:** one value (`status:draft`), a range (`count:1..5`, `finishBy:today-6d..today`), a nested filter on related items (`author:(verified:true)`, `tags:(name:sale)`), or a comma-separated list of values and ranges.
- **A comma means "or, on this field"**, and each entry has its own prefix: `label:^Review,^Other`, `count:<3,>10`, `count:1..5,20..30`, `finishBy:<today,null`. Plain values compile to the field's list operator when it has one (`status:draft,published` → `in`), anything else to an `OR`. Space means "and", comma means "or". After a value, autocomplete offers "Or another value" (`,`), and for to-many relationships also "And another value" (a second `tags:` term): `tags:#a,#b` has either, `tags:#a tags:#b` has both.
- **Value prefixes are operators:** `>` `>=` `<` `<=` for numbers and dates; for text, no prefix means contains, `=` is exactly, `^` starts with and `$` ends with. Field adapters declare their operators as `{ sigil, operand, label, type }`; the compiler picks one by prefix and value shape, so nothing about operators is in the grammar.
- **`null`** (bare, not quoted) matches empty fields through the adapter's `resolveNull`, including a to-one relationship with no item (`author:null`).
- **`key:()`** matches the empty filter, so a relationship has a related item: `tags:()` has any tags and `-tags:()` has none; `author:()` has an author. A to-many relationship is a list, never null, so `tags:null` is an error that suggests these. (Prisma treats an empty to-one relation filter as no filter, so the to-one adapter compiles `author:()` to `NOT { author: null }`.) Choosing a relationship field in autocomplete inserts `key:()` with the caret inside (exclude it with Shift or Alt+Shift+N). Inside, everything works as at the top level (a field prefix highlights the field; other words search the related list, and Enter applies them), plus one more option: "Pick a specific item…" inserts `#()`.
- **`-` excludes** a filter, a group or a word: `-status:draft`, `-(a:1 b:2)`, `-cheap`. There are no negative operators. "Every tag matches" is written as no tag failing to match: `-tags:(-(name:sale))`.
- **`OR`** is only an operator in capitals; lowercase `or` is a search word. Mixing `OR` with other filters at one level needs parentheses: `(a:1 OR b:2) c:3` is fine, `a:1 OR b:2 c:3` is an error. Adjacent words count as one phrase, so `black jacket OR coat` is fine.
- **Dates** compare as whole days: `finishBy:2026-11-05` is that day, `>2026-11-05` starts on the 6th, `<=2026-11-05` includes the 5th, and a range includes both ends. Timestamps with an offset compare as instants. Relative values (`today`, `today-7d`, `today+1w`, `today-3mo`, `today-1y`, `now-24h`) stay relative in the source, URL and saved state. A day can carry a timezone: `2026-11-05[Australia/Sydney]`.
- **Related items:** `#id` picks an item (`author:#a1`); any other value searches the related list with the relationship's own search fields (`author:jane`, `author:"jane austen"`, the same as `author:(jane)`). A list mixes both and matches any of them: `author:#a1,#a2,jane`. `#id` on its own matches an item of the list being filtered. `#` therefore starts a reference at the beginning of a word; quote it to search for it.
- **References display as chips** with the item's label and a ↗ link, once looked up (`useReferenceLabels`). Missing or inaccessible items show as "Unknown author" and still apply. `#` means "pick one item", and `#id` is that item. **`#(…)` is a picker:** inside is a query of the related list with exactly the syntax and behaviour of the relationship select on the edit page (words search, filters narrow, filter suggestions above the results, the first result highlighted; `#` itself isn't offered inside). Picking a result replaces the whole `#(…)` with `#id` (and inside `key:(…)` also finishes that filter). `#(…)` never compiles, so an unfinished pick can't apply. Typing `#ja` directly also suggests items matching "ja". Otherwise related items are only suggested when an item chip is selected to replace it. A plain relationship value is a search in its own right, so Enter applies it.
- **Select filters** (a relationship's configured filter for selectable items) only apply on the edit page. The filter bar reaches every related item, so existing data stays findable.

## Modules

- `filter.grammar` defines the syntax without list metadata; `tokens.ts` is its external tokenizer (words, keys, values, `OR`, `-`). `parser.ts` and `parser.terms.ts` are generated: run `generate:filter-parser` from `packages/core`. Do not edit them.
- `syntax.ts` connects the parser to CodeMirror and provides tree helpers, syntax-error messages and highlighting.
- `compiler.ts` validates field semantics and converts the tree to a Keystone `where` input. Recovered (malformed) syntax never compiles.
- `fields.ts` builds field adapters from list metadata and the built-in field controllers, so GraphQL conversion keeps each controller's semantics.
- `cursor.ts` resolves the caret to an element (a search word or new filter), a key, a value or quoted text, and indexes terms and relationship references.
- `language.ts` turns a cursor context into completions and edits. `editing.ts` pairs quotes and parentheses, adds `#`s to quoted text as typing or pasting makes it contain `"` (`"a|b"` + `"` → `#"a"|b"#`), and joins a typed comma onto the value before it (`status:draft |` + `,` → `status:draft,|`).
- `format.ts` respaces (one space between elements, none inside parentheses), moves search words first in valid queries, and breaks lines between top-level elements. The editor formats on blur.
- `json-filter.ts` belongs to the paste adapter: schema-valid filter JSON becomes filter text when its semantics can be checked through the adapters. `none` and `every` become `-key:(…)` and `-key:(-(…))`.

## Editing

Completions step through a filter: choosing a field inserts `key:`, then values (select options, true/false, related items, "Is empty") and value prefixes are offered; choosing a value adds a space, ready for the next filter. Text values are quoted as they're started, though bare text still parses: choosing a text field inserts `key:""` with the caret inside (its operators are offered before the quotes, at `key:|""`), and typing the first character of an empty text value wraps it in quotes. Select values are checkboxes instead: Enter toggles the highlighted option in or out of the comma list (replacing partly typed text), the menu stays open on that option, and space ends the filter. Enter takes the highlighted completion when a value is required or the typed text begins a field or value name; otherwise it applies the query. Holding Shift turns field completions into exclusions (`-key:`). Alt+Shift+N excludes the filter at the caret (or includes it again, removing its `-`) and, with a selection, excludes the selected filters; Alt+Shift+G groups a selection. The completion popup shows the keyboard hints that apply, including whether Alt+Shift+N would exclude or include.

The list page applies valid queries on Enter and on blur. Only `q` is read from URLs and saved list state. Configured initial filters are converted with the JSON paste adapter; an unrepresentable one raises an error.

Relationship fields on the edit page reuse the editor as a query over the related list: words search it, filters narrow it, and the results are listed first with the first highlighted, so Enter picks it. To-one fields look like a select showing the current item (with ↗ and clear); opening one shows the query in a popover. To-many fields show the selected items as chips followed by the query; picking adds a chip and clears the query. The relationship's select filter is applied without appearing in the query.

## Tests

`editor.test.tsx` mounts the real CodeMirror editor in jsdom. `makeEditor('content|', fields)` marks a caret; `|selected text|` marks a selection. Snapshots print the caret in the source, then the completions with `[x]` for the highlighted one. `tests/fields.ts` mirrors the adapters `fields.ts` builds. Layout is stubbed in jsdom, so line breaking is covered by `format.test.ts` and browser checks.

Run with `node node_modules/vitest/vitest.mjs run packages/core/src/admin-ui/pages/ListPage/filter-expression` from the workspace root.
