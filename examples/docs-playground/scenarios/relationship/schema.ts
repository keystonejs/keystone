import { list } from '@keystone-6/core'
import { allowAll } from '@keystone-6/core/access'
import { relationship, text } from '@keystone-6/core/fields'

export const lists = {
  Author: list({
    access: allowAll,
    fields: {
      name: text({ validation: { isRequired: true } }),
      posts: relationship({ ref: 'Post.author', many: true }),
    },
  }),
  Post: list({
    access: allowAll,
    ui: { listView: { initialColumns: ['title', 'author'] } },
    fields: {
      title: text({ validation: { isRequired: true } }),
      author: relationship({ ref: 'Author.posts' }),
    },
  }),
}
