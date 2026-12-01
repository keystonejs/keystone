---
title: 'Lesson 2: Creating relationships'
description: 'Learn Keystone: Lesson 2'
---

Learn how to connect two content types to each other and configure how you make those connections in Admin UI.

## Where we left off

In the [first lesson](/docs/walkthroughs/lesson-1) we set up a SQLite database and added a `User` list. Now we’ll add a `Post` list and connect the two.

## Make a Lists object

Pull the `lists` definition out of `config()` so you can add to it. You can keep the object in `keystone.ts` or export it from `schema.ts` and import it into `keystone.ts`.

## Create a Post list

Add a `Post` entry to `lists` with a `text()` field for its title. We’ll add the content field in [Lesson 5](/docs/walkthroughs/lesson-5).

## Connect Users with Posts

A post has one author, and an author can have many posts. Set `Post.author` to reference `User.posts` and `User.posts` to reference `Post.author`. Only the `posts` side needs `many: true`.

This is a [two-sided relationship](/docs/guides/relationships#two-sided). Create a post and select Alex as the author in the Admin UI.

{% playground example="walkthrough-2" view="admin" adminPath="/posts/create" /%}

## Configure a field’s appearance

The `author` field uses the default select input so an editor can choose an author on the post form. To give editors an overview of an author’s posts, set `displayMode: 'table'` on the `posts` field. Its read-only table lets editors open the related posts. They can change the author from the post form.

{% playground example="walkthrough-2" view="schema" /%}

Open Alex’s record to see the relationship from the other side.

{% playground example="walkthrough-2" view="admin" adminPath="/users/1" /%}

## Next lesson

{% related-content %}
{% well
   heading="Lesson 3: Publishing workflows"
   grad="grad1"
   href="/docs/walkthroughs/lesson-3"
   target="" %}
Support publishing needs with Keystone's `select` and
`timestamp` fields
{% /well %}
{% /related-content %}
