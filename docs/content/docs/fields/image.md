---
title: "Image"
description: "A reference of Keystone's image field type, configuration and options."
---

An `image` field represents an image file, i.e. `.jpg`, `.png`, `.webp`, or `.gif`.

See [the Images and Files guide](../guides/images-and-files) for details on how to configure `storage` for the `image` field type.

{% api symbol="@keystone-6/fields-media-multipart#image" /%}

{% api symbol="@keystone-6/fields-media-multipart#ImageFieldConfig" /%}

This example stores uploads on the server. See [images and files](../guides/images-and-files) for multipart middleware and serving the uploads.

{% playground example="image" view="schema" /%}
