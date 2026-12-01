// docs:collapse-start
import { list } from '@keystone-6/core'
import { allowAll } from '@keystone-6/core/access'
import { relationship, select, text, timestamp } from '@keystone-6/core/fields'
// docs:collapse-end

export const lists = {
  // docs:collapse-start
  User: list({
    access: allowAll,
    fields: {
      name: text({ validation: { isRequired: true } }),
      email: text({ validation: { isRequired: true }, isIndexed: 'unique' }),
      posts: relationship({
        ref: 'Post.author',
        many: true,
        ui: { displayMode: 'table', columns: ['title'], itemView: { fieldMode: 'read' } },
      }),
    },
  }),
  // docs:collapse-end
  Post: list({
    access: allowAll,
    fields: {
      title: text(),
      author: relationship({ ref: 'User.posts' }),
      // docs:highlight
      publishedAt: timestamp(),
      // docs:highlight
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
}
