---
title: "Custom Admin UI Navigation"
description: "In this guide, we'll show you how to create a custom Navigation component to be rendered in the Admin UI."
---

## Adding the custom navigation component to the Admin UI

Set `components.Navigation` in the named `components` export of `admin/config.tsx`. Include a `NavItem` pointing to `/` to keep the Dashboard in your navigation.

The example adds a Workshop page to the Admin UI navigation and maps the visible lists to their routes. Open the Admin UI tab and follow the Workshop link.

{% playground example="custom-admin-ui-navigation" defaultTab="admin/config.tsx" /%}

## Navigation props

{% api symbol="@keystone-6/core/admin-ui/components#NavigationProps" /%}

## Components

### NavContainer {% #navigation-container %}

{% api symbol="@keystone-6/core/admin-ui/components#NavContainer" /%}

{% api symbol="@keystone-6/core/admin-ui/components#NavList" /%}

### List navigation {% #list-nav-items %}

{% api symbol="@keystone-6/core/admin-ui/components#getHrefFromList" /%}

### NavItem

{% api symbol="@keystone-6/core/admin-ui/components#NavItem" /%}

{% api symbol="@keystone-6/core/admin-ui/components/Navigation#NavItemProps" /%}

## Related resources

{% related-content %}
{% well
heading="Example: Custom Admin UI Navigation"
href="https://github.com/keystonejs/keystone/tree/main/examples/custom-admin-ui-navigation"
target="_blank" %}
Adds a custom navigation component to the Admin UI. Builds on the Task Manager starter project.
{% /well %}
{% well
heading="Custom Admin UI Logo Guide"
href="/docs/guides/custom-admin-ui-logo" %}
Learn how to add your own custom logo to Keystone’s Admin UI.
{% /well %}
{% well
heading="Custom Admin UI Pages Guide"
href="/docs/guides/custom-admin-ui-pages" %}
Learn how to add your own custom pages to Keystone’s Admin UI.
{% /well %}
{% /related-content %}
