---
'@keystone-6/fields-media-multipart': patch
---

Fixes image uploads with JPEG dimensions beyond the first 1 KiB. The metadata read now defaults to 64 KiB and can be configured per field with `maxImageMetadataBytes`.
