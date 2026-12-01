import { createRoot } from 'react-dom/client'
import { GraphiQL, type GraphiQLProps } from 'graphiql'
import { connect, showError } from './connect.ts'
import 'graphiql/style.css'
import './graphiql.css'

const storage: GraphiQLProps['storage'] = {
  length: 0,
  clear() {},
  getItem: () => null,
  setItem() {},
  removeItem() {},
}

connect()
  .then(endpoint => {
    const root = document.getElementById('root')
    if (!root) throw new Error('Missing GraphiQL root')
    const defaultQuery = JSON.parse(
      document.getElementById('initial-query')?.textContent ?? 'null'
    ) as string | null
    const fetcher: GraphiQLProps['fetcher'] = async parameters => {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(parameters),
      })
      return response.json()
    }
    createRoot(root).render(
      <GraphiQL
        fetcher={fetcher}
        defaultQuery={defaultQuery ?? undefined}
        storage={storage}
        shouldPersistHeaders={false}
        showPersistHeadersSettings={false}
        isHeadersEditorEnabled={false}
        defaultEditorToolsVisibility={false}
      >
        <GraphiQL.Logo>{null}</GraphiQL.Logo>
        <GraphiQL.Toolbar>{() => null}</GraphiQL.Toolbar>
      </GraphiQL>
    )
  })
  .catch(showError)
