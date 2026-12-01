// docs:collapse-start
import { list } from '@keystone-6/core'
import { allowAll } from '@keystone-6/core/access'
import { checkbox, relationship, text } from '@keystone-6/core/fields'
// docs:collapse-end

export const lists = {
  Author: list({
    access: allowAll,
    fields: {
      name: text({ validation: { isRequired: true } }),
      posts: relationship({
        ref: 'Post.author',
        many: true,
        ui: {
          // docs:highlight
          displayMode: 'table',
          columns: ['title', 'published'],
          initialSort: { field: 'title', direction: 'ASC' },
          itemView: { fieldMode: 'read' },
        },
      }),
      reviewedPosts: relationship({
        ref: 'Post.reviewer',
        many: true,
        ui: { displayMode: 'count', itemView: { fieldMode: 'read' } },
      }),
    },
  }),
  Post: list({
    access: allowAll,
    ui: { listView: { initialColumns: ['title', 'author'] } },
    fields: {
      title: text({ validation: { isRequired: true } }),
      published: checkbox(),
      author: relationship({ ref: 'Author.posts' }),
      reviewer: relationship({ ref: 'Author.reviewedPosts', ui: { hideCreate: true } }),
    },
  }),
}
