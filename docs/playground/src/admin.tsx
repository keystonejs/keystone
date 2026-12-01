import { type ComponentType, useCallback, useEffect, useMemo, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import { Route, Router, Switch, useLocation, useSearch } from 'wouter'
import { useHashLocation } from 'wouter/use-hash-location'

import {
  KeystoneProvider,
  useKeystone,
  type KeystoneRouter,
} from '@keystone-6/core/admin-ui/context'
import { getCreateItemPage } from '@keystone-6/core/___internal-do-not-use-will-break-in-patch/admin-ui/pages/CreateItemPage'
import { HomePage } from '@keystone-6/core/___internal-do-not-use-will-break-in-patch/admin-ui/pages/HomePage'
import { getItemPage } from '@keystone-6/core/___internal-do-not-use-will-break-in-patch/admin-ui/pages/ItemPage'
import { getListPage } from '@keystone-6/core/___internal-do-not-use-will-break-in-patch/admin-ui/pages/ListPage'
import { NoAccessPage } from '@keystone-6/core/___internal-do-not-use-will-break-in-patch/admin-ui/pages/NoAccessPage'
import type { AdminConfig, FieldViews } from '@keystone-6/core/types'
import { connect, showError } from './connect.ts'

function usePathname() {
  return useLocation()[0]
}

function useSearchString() {
  const search = useSearch()
  return search ? `?${search}` : ''
}

type CustomPages = Record<string, ComponentType>

function AdminRoutes({ pages }: { pages: CustomPages }) {
  const { lists, error } = useKeystone()
  const SigninPage = pages['/signin']
  const routes = useMemo(
    () =>
      Object.values(lists).flatMap(list => [
        {
          path: `/${list.path}/create`,
          component: getCreateItemPage({ listKey: list.key }),
        },
        { path: `/${list.path}/:id`, component: getItemPage({ listKey: list.key }) },
        { path: `/${list.path}`, component: getListPage({ listKey: list.key }) },
      ]),
    [lists]
  )
  if (SigninPage && error) return <SigninPage />

  return (
    <Switch>
      {Object.entries(pages).map(([path, component]) => (
        <Route key={path} path={path} component={component} />
      ))}
      {routes.map(({ path, component }) => (
        <Route key={path} path={path} component={component} />
      ))}
      <Route path="/no-access" component={NoAccessPage} />
      <Route path="/" component={HomePage} />
    </Switch>
  )
}

function AdminUI({
  apiPath,
  fieldViews,
  adminConfig,
  pages,
}: {
  apiPath: string
  fieldViews: FieldViews
  adminConfig: AdminConfig
  pages: CustomPages
}) {
  const [, navigate] = useLocation()
  const navigationBlocker = useRef<() => boolean>(undefined)
  const useNavigationBlocker = useCallback<KeystoneRouter['useNavigationBlocker']>(
    function useNavigationBlocker({ shouldBlockNavigation }) {
      useEffect(() => {
        navigationBlocker.current = shouldBlockNavigation
        return () => {
          navigationBlocker.current = undefined
        }
      }, [shouldBlockNavigation])
    },
    []
  )
  const keystarRouter = useMemo<KeystoneRouter>(
    () => ({
      navigate(href, options) {
        if (!navigationBlocker.current?.()) navigate(href, options)
      },
      useHref(href: string) {
        return href.startsWith('/') && !href.startsWith('//') ? `#${href}` : href
      },
      usePathname,
      useSearch: useSearchString,
      useNavigationBlocker,
    }),
    [navigate, useNavigationBlocker]
  )

  return (
    <KeystoneProvider
      adminConfig={adminConfig}
      apiPath={apiPath}
      fieldViews={fieldViews}
      router={keystarRouter}
    >
      <AdminRoutes pages={pages} />
    </KeystoneProvider>
  )
}

export function startAdmin(fieldViews: FieldViews, adminConfig: AdminConfig, pages: CustomPages) {
  connect()
    .then(endpoint => {
      const root = document.getElementById('root')
      if (!root) throw new Error('Missing Admin UI root')
      createRoot(root).render(
        <Router hook={useHashLocation}>
          <AdminUI
            apiPath={endpoint.pathname}
            fieldViews={fieldViews}
            adminConfig={adminConfig}
            pages={pages}
          />
        </Router>
      )
    })
    .catch(showError)
}
