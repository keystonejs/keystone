---
title: "Cloudinary Image"
description: "A reference of Keystone's cloudinaryImage field type, configuration and options."
---

Upload images to your Cloudinary account via Keystone's Admin UI.
Install `graphql-upload@17.1` and register its middleware on your GraphQL endpoint as shown below. If you set `graphql.path`, use that same path for the middleware.

{% api symbol="@keystone-6/cloudinary#cloudinaryImage" /%}

{% api symbol="@keystone-6/cloudinary/index#CloudinaryImageFieldConfig" /%}

This example requires Cloudinary credentials and multipart upload middleware on the server.

{% playground example="cloudinaryimage" view="schema" /%}
