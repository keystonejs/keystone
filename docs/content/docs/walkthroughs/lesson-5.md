---
title: 'Lesson 5: Document field'
description: 'Learn Keystone: Lesson 5'
---

Learn how to implement a powerful and customisable Rich Text editing experience with Keystone’s `document` field.

## Where we left off

In [Lesson 2](/docs/walkthroughs/lesson-2) we defined a `Post` list with a title and author. Now we’ll give editors a place to write the post itself.

## Add the Document field

The [document field](/docs/fields/document) stores rich text as structured data. Install the package in your project:

```sh
npm install @keystone-6/fields-document
```

Import `document` from `@keystone-6/fields-document` and add `content: document()` to `Post.fields` for a basic editor.

## Customise the Document field

Enable [formatting](/docs/guides/document-fields#formatting), links, dividers, and layouts to give editors more ways to structure a post.

{% playground example="walkthrough-5" view="schema" /%}

Edit the seeded post in the Admin UI. Try adding a heading or a two-column layout, then save it.

{% playground example="walkthrough-5" view="admin" adminPath="/posts/1" /%}

Run the query to see the structured document returned by GraphQL. See the [document field guide](/docs/guides/document-fields) to render it in your frontend.

{% playground example="walkthrough-5" view="graphiql" /%}

## Next steps

Congratulations! You've now built a Keystone app from an empty folder and have the basics in place for a functional blog that you can could connect to a frontend of your choice.

This lesson marks the end of this learning series. To dive deeper into Keystone's capabilities take a look at the following:

{% related-content %}
{% well heading="Examples" grad="grad1" href="/docs/examples" target="" %}
A growing collection of projects you can run locally to learn more about Keystone’s capabilities
{% /well %}

{% well
   heading="Guides"
   grad="grad1"
   href="/docs/guides/overview"
   target="" %}
Practical explanations of Keystone's fundamental building blocks
{% /well %}
{% /related-content %}
