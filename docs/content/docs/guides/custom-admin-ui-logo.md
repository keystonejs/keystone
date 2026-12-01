---
title: "Custom Admin UI Logo"
description: "Learn how to customize Keystone’s Admin UI with your own logo."
---

Add a named `components` export to `admin/config.tsx` at the root of your Keystone project. Set `components.Logo` to the React component you want the Admin UI to render.

The example uses `Heading` from `@keystar/ui`, the design system used by Keystone’s Admin UI. Open the Admin UI tab to see the logo above the navigation.

{% playground example="custom-admin-ui-logo" /%}

## Related resources

{% related-content %}
{% well
heading="Example: Custom Admin UI Logo"
href="https://github.com/keystonejs/keystone/tree/main/examples/custom-admin-ui-logo"
target="_blank" %}
Adds a custom logo component in the Admin UI. Builds on the Task Manager starter project.
{% /well %}
{% well
heading="Custom Admin UI Navigation Guide"
href="/docs/guides/custom-admin-ui-navigation" %}
Learn how to create your own custom Navigation components in Keystone’s Admin UI.
{% /well %}
{% well
heading="Custom Admin UI Pages Guide"
href="/docs/guides/custom-admin-ui-pages" %}
Learn how to add your own custom pages to Keystone’s Admin UI.
{% /well %}

{% /related-content %}
