# Keystone Docs

This is for information on how to use the Keystone website. Please check out the [style guide](../STYLE_GUIDE.md) for the style choices of how to write keystone docs.

## Running the docs site in Dev

Run `pnpm dev` from the `/docs` directory

## Docsmill API reference

The generator reads the built declaration files behind Keystone's package exports. The docs build and dev commands build the packages and regenerate the API pages. To run just this step from `docs`:

```sh
pnpm build:api-reference
```

The docs site reads the generated snapshot from `docs/generated/api-reference`. The Docsmill source used by the generator lives in `docs/scripts/api-reference/docsmill`.

Place an API definition in a docs page with a standalone tag. For example:

```markdoc
{% api symbol="@keystone-6/core/types#KeystoneConfig" /%}
```

If a symbol appears in multiple tags, set `canonical=true` on the one that should receive links. Otherwise the first placement in docs path order receives them.

To place a named Keystone supporting type, use its package and declaration path before the `#`. For example, `@keystone-6/core/types/config/index#KeystoneConfigDb` selects a type from `types/config/index.d.ts` in the built declarations.

Run the generator again after changing tags or rebuilding Keystone. The [API reference](/docs/reference/api) has one page per package, with supporting types nested under the symbols that reference them. JSDoc appears in full as formatted Markdown, including in member definitions. TypeScript standard library names appear as plain text.

Add `--measure` to compare generation without writing a snapshot. Use `--scope=keystone` for the Keystone-only baseline. The default scope follows references through dependencies.

## How is the website built?

The website is a Next.js app. It is statically rendered for deployment. Documentation is spread between mdx files and some JS files (mostly for layout).

## Adding code highlighting

This website uses [Prism](https://github.com/PrismJS/prism), with slight modifications to code blocks for code highlighting and collapse blocks.

To add line highlights, you can use curly braces `{}` containing numbers or ranges separated by commas after the language.

So a base JS format would look like

```
\`\`\`js{5}
```

if you want to highlight line 5.

To highlight lines 5-10 you would write

```
\`\`\`js{5-10}
```

You can include multiple numbers and ranges:

```
\`\`\`js{1,3,5-10,15,17-19}
```

You should use code highlighting to highlight new code, or the most relevant code in a code block.

## Collapsing part of a code block

Sometimes you want to include only part of a code snippet. For this, you can collapse code blocks.

The syntax for this is

```
\`\`\`js[4-7]
```

For collapsing, you must specify a range, you cannot just specify a line.

You can specify multiple ranges to collapse

```
\`\`\`js[1-5,8-10]
```

## Collapsing and highlighting together

You can include collapsing and highlighting together.

```
\`\`\`js{1-3}[4-5]
```

You can provide the two lists in any order

```
\`\`\`js[4-5]{1-3}
```

You can only include one set of collapse ranges and one set of highlight lines.

## Interactive examples

Create `docs/playground/scenarios/<id>/schema.ts` and export a `lists` object. A schema file is enough to run the example. Add `seed.sql` to populate the example’s in-memory SQLite database or `query.graphql` to prefill GraphiQL.

Insert the example in any docs page with a Markdoc tag:

```markdoc
{% playground example="notes" adminPath="/notes/create" /%}
```

The tabs show `schema.ts`, Admin UI, GraphiQL, `schema.graphql`, and `schema.prisma`. Set `defaultTab` to a tab label or key, such as `admin` or `schema.graphql`. Live views load when their tab opens. To show one view, set `view` to `schema`, `admin`, `graphiql`, `graphql`, or `prisma`. Set `adminBelow=true` to show the Admin UI below the other tabs. Set `liveCollapsed=true` on an Admin UI or GraphiQL view outside the tab bar to load it after the reader opens it.

For Admin UI customization examples, add `admin/config.tsx` or static `.tsx` pages under `admin/pages`. The playground uses those files in its Admin UI and displays their source before the schema tabs.

Set `adminPath` to open the Admin UI on a specific route. Add `// docs:start` and `// docs:end` on their own lines to display only the code between them. Put `// docs:highlight` above a line to highlight it. Use `// docs:collapse-start` and `// docs:collapse-end` around lines readers can expand, such as imports or supporting lists. The rendered snippet hides these comments.

For an example that requires Node APIs or external services, export `browser = false` and use a source or generated schema view. Export `database = 'postgresql'` for a PostgreSQL schema example.

The docs builds generate the schemas and check the examples with TypeScript before publishing the playgrounds. Run `node docs/playground/build.ts` from the repository root after editing an example, or add `--check` to generate and type-check without building the browser bundles.
