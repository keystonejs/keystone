// docs:collapse-start
import { list } from '@keystone-6/core'
import { allowAll } from '@keystone-6/core/access'
import { relationship, text, timestamp } from '@keystone-6/core/fields'
import { document } from '@keystone-6/fields-document'
// docs:collapse-end

export const lists = {
  Post: list({
    access: allowAll,
    ui: { listView: { initialColumns: ['title', 'author'] } },
    fields: {
      title: text({ validation: { isRequired: true } }),
      content: document({ formatting: true, links: true }),
      publishDate: timestamp(),
      author: relationship({ ref: 'Author.posts' }),
    },
  }),
  Author: list({
    access: allowAll,
    fields: {
      name: text({ validation: { isRequired: true } }),
      posts: relationship({ ref: 'Post.author', many: true }),
    },
  }),
}
