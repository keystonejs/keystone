// docs:collapse-start
import { createAuth, jwtSessions, password } from '@keystone-6/auth'
import { list } from '@keystone-6/core'
import type { KeystoneConfig } from '@keystone-6/core/types'
import { relationship, select, text, timestamp } from '@keystone-6/core/fields'
// docs:collapse-end

const sessionStrategy = jwtSessions({ maxAge: 60 * 60 * 24 })
const { withAuth } = createAuth({
  listKey: 'User',
  identityField: 'email',
  passwordField: 'password',
  sessionStrategy,
  getAuthenticatedItemId: context => context.session?.user.id,
})

export const lists = {
  User: list({
    access: context => !!context.session?.user,
    fields: {
      name: text({ validation: { isRequired: true } }),
      email: text({ validation: { isRequired: true }, isIndexed: 'unique' }),
      posts: relationship({ ref: 'Post.author', many: true }),
      // docs:highlight
      password: password({ validation: { isRequired: true } }),
    },
  }),
  // docs:collapse-start
  Post: list({
    access: context => !!context.session?.user,
    fields: {
      title: text(),
      author: relationship({ ref: 'User.posts' }),
      publishedAt: timestamp(),
      status: select({
        options: [
          { label: 'Published', value: 'published' },
          { label: 'Draft', value: 'draft' },
        ],
        defaultValue: 'draft',
        ui: { displayMode: 'segmented-control' },
      }),
    },
  }),
  // docs:collapse-end
}

export function configure(base: KeystoneConfig) {
  return withAuth({
    ...base,
    async getSession({ context }) {
      const data = await sessionStrategy.get({ context })
      if (!data) return
      const user = await context.sudo().db.User.findOne({ where: { id: data.sub } })
      return user ? { user } : undefined
    },
  })
}
