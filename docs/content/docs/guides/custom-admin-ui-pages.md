---
title: "Custom Admin UI Pages"
description: "Learn how to add custom pages to the Keystone Admin UI."
---

## Getting Started

Create `admin/pages/custom-page.tsx` in your Keystone project and default-export a React component. Keystone adds it to the Admin UI at `/custom-page`. Custom pages support the component export. Next.js data fetching exports such as `getStaticProps` are unavailable here.

The live example opens at `/custom-page`. Use the `admin/config.tsx` tab to see how the page is linked from the navigation.

{% playground example="custom-admin-ui-pages" adminPath="/custom-page" defaultTab="admin" /%}

## Adding Admin UI layout

Wrap the page in `PageContainer` from `@keystone-6/core/admin-ui/components` to use the standard Admin UI layout. Pass a React element to its `header` prop. The example uses `Heading` and `Text` from `@keystar/ui` to match Keystone’s typography.

## Custom route in Admin UI Navigation

Export `components.Navigation` from `admin/config.tsx` and add a `NavItem` with `href="/custom-page"`. See the [Custom Admin UI Navigation guide](./custom-admin-ui-navigation) for details on rendering the Dashboard and list links.

Restart Keystone after adding `admin/config.tsx` so it loads the new navigation.

## Related resources

{% related-content %}
{% well
heading="Example: Custom Admin UI Pages"
href="https://github.com/keystonejs/keystone/tree/main/examples/custom-admin-ui-pages"
target="_blank" %}
Adds a custom page in the Admin UI. Builds on the Task Manager starter project.
{% /well %}
{% well
heading="Custom Admin UI Logo Guide"
href="/docs/guides/custom-admin-ui-logo" %}
Learn how to add your own custom logo to Keystone’s Admin UI.
{% /well %}
{% well
heading="Custom Admin UI Navigation Guide"
href="/docs/guides/custom-admin-ui-navigation" %}
Learn how to create your own custom Navigation components in Keystone’s Admin UI.
{% /well %}
{% /related-content %}
