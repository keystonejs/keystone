---
title: 'Lesson 3: Publishing workflows'
description: 'Learn Keystone: Lesson 3'
---

Learn how to add a publishing workflow to your app using Keystone’s `select` and `timestamp` fields.

## Where we left off

In the [last lesson](/docs/walkthroughs/lesson-2) we connected posts to their authors. Now we’ll give editors a way to decide which posts to publish and when.

## Build a publishing workflow

### Add a publish date

Add a `publishedAt: timestamp()` field to let editors set a date and time. Leave it empty for drafts that don’t have a publication date yet.

### Add a published status

Use a [`select` field](/docs/fields/select) for the Draft and Published states. Set `defaultValue: 'draft'` so new posts start as drafts, and set `ui.displayMode` to `'segmented-control'` so editors can see both options.

{% playground example="walkthrough-3" view="schema" /%}

Create a post to see the default status, or open an existing post to edit its date and status.

{% playground example="walkthrough-3" view="admin" adminPath="/posts/create" /%}

{% hint kind="tip" %}
Use a [hook](/docs/config/hooks) to update `publishedAt` automatically when a post moves from draft to published.
{% /hint %}

## Looking at the GraphQL API

Run this query to find published posts. Try removing the `where` filter to include drafts, or add a `publishedAt` filter to narrow the results by date.

{% playground example="walkthrough-3" view="graphiql" /%}

## Next lesson

{% related-content %}
{% well
   heading="Lesson 4: Auth & Sessions"
   grad="grad1"
   href="/docs/walkthroughs/lesson-4"
   target="" %}
Add sessions, password protection, and a sign-in screen to your Keystone app
{% /well %}
{% /related-content %}
