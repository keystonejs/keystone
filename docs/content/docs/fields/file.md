---
title: "File"
description: "A reference of Keystone's file field type, configuration and options."
---

A `file` field represents a file of any type.

See [the Images and Files guide](../guides/images-and-files) for details on how to configure `storage` for the `file` field type.

{% api symbol="@keystone-6/fields-media-multipart#file" /%}

{% api symbol="@keystone-6/fields-media-multipart#FileFieldConfig" /%}

This example stores uploads on the server. See [images and files](../guides/images-and-files) for multipart middleware and serving the uploads.

{% playground example="file" view="schema" /%}
