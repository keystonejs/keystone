---
title: "Image"
description: "A reference of Keystone's image field type, configuration and options."
---

An `image` field represents an image file, i.e. `.jpg`, `.png`, `.webp`, or `.gif`.

See [the Images and Files guide](../guides/images-and-files) for details on how to configure `storage` for the `image` field type.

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

Options:

- `storage`(required): An object that defines how to upload (`put`), delete (`delete`) and get a URL to the file (`url`).
- `maxImageMetadataBytes`: The maximum number of bytes inspected to determine image dimensions. Defaults to 64 KiB (65,536 bytes). Increase it to support JPEGs with larger metadata before the frame header.
