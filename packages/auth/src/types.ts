import type { BaseListTypeInfo, KeystoneContext } from '@keystone-6/core/types'

type AuthenticatedItemId = string | number | undefined

export type AuthConfig<ListTypeInfo extends BaseListTypeInfo> = {
  /** The key of the list to authenticate users with */
  listKey: ListTypeInfo['key']
  /** Key of the uniquely indexed field that stores the user identity. */
  identityField: ListTypeInfo['fields']
  /** Key of the `password()` field used to verify credentials. */
  passwordField: ListTypeInfo['fields']
  /** Use `jwtSessions()`, `storedSessions()`, or a custom strategy. */
  sessionStrategy: {
    start: (args: {
      context: KeystoneContext<ListTypeInfo['all']>
      data: { sub: string }
    }) => Promise<string>
    end: (args: { context: KeystoneContext<ListTypeInfo['all']> }) => Promise<void>
  }
  /** Returns the authenticated item ID from `context.session`, or `undefined` for a session without an authenticated item. */
  getAuthenticatedItemId: (context: KeystoneContext<ListTypeInfo['all']>) => AuthenticatedItemId
}
