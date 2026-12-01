---
title: "Image"
description: "A reference of Keystone's image field type, configuration and options."
---

An `image` field represents an image file, i.e. `.jpg`, `.png`, `.webp`, or `.gif`.

See [the Images and Files guide](../guides/images-and-files) for details on how to configure `storage` for the `image` field type.

{% api symbol="@keystone-6/fields-media-multipart#image" /%}

{% api symbol="@keystone-6/fields-media-multipart#ImageFieldConfig" /%}

```typescript
import { config, list } from '@keystone-6/core';
import graphqlUploadExpress from 'graphql-upload/graphqlUploadExpress.mjs';
import { image } from '@keystone-6/fields-media-multipart';
import fs from 'node:fs/promises';

export default config({
  server: {
    extendExpressApp(app) {
      app.use('/api/graphql', graphqlUploadExpress({ maxFileSize: 10 * 1024 * 1024, maxFiles: 10 }));
    },
  },
  lists: {
    SomeListName: list({
      fields: {
        avatar: image({
          storage: {
            async put(key, stream) {
              await fs.writeFile(`public/files/${key}`, stream)
            },
            async delete(key) {
              await fs.unlink(`public/files/${key}`)
            },
            url(key) {
              return `http://localhost:3000/files/${key}`
            },
          },
        }),
        /* ... */
      },
    }),
    /* ... */
  },
  /* ... */
});
```
