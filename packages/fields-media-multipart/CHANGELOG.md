# @keystone-6/fields-media-multipart

## 1.0.1

### Patch Changes

- [#10145](https://github.com/keystonejs/keystone/pull/10145) [`286ddd8`](https://github.com/keystonejs/keystone/commit/286ddd812e7868091c1b7b2de57e4d1b1e846fcc) Thanks [@emmatown](https://github.com/emmatown)! - Fix image uploads with the latest `image-size` release

- [#10145](https://github.com/keystonejs/keystone/pull/10145) [`286ddd8`](https://github.com/keystonejs/keystone/commit/286ddd812e7868091c1b7b2de57e4d1b1e846fcc) Thanks [@emmatown](https://github.com/emmatown)! - Fixes image uploads with JPEG dimensions beyond the first 1 KiB. The metadata read now defaults to 64 KiB and can be configured per field with `maxImageMetadataBytes`.

## 1.0.0

### Minor Changes

- [#10069](https://github.com/keystonejs/keystone/pull/10069) [`e899729`](https://github.com/keystonejs/keystone/commit/e8997291a3302e2dd813994c899feae4462d6e94) Thanks [@emmatown](https://github.com/emmatown)! - Moves `image` and `file` fields to new `@keystone-6/fields-media-multipart` package

- [#10069](https://github.com/keystonejs/keystone/pull/10069) [`e899729`](https://github.com/keystonejs/keystone/commit/e8997291a3302e2dd813994c899feae4462d6e94) Thanks [@emmatown](https://github.com/emmatown)! - Updates the `graphql-upload` peer dependency to `^17.1.0`.

### Patch Changes

- Updated dependencies [[`994feda`](https://github.com/keystonejs/keystone/commit/994feda6f10b37bcb5dc07c5f0cfae835fdc9f61), [`3b02d18`](https://github.com/keystonejs/keystone/commit/3b02d18919cf678a73f11eb39d4514cf01130d5f), [`85039b8`](https://github.com/keystonejs/keystone/commit/85039b8fb14f814908e855d2a92b1e7c13078263), [`994feda`](https://github.com/keystonejs/keystone/commit/994feda6f10b37bcb5dc07c5f0cfae835fdc9f61), [`d69db9c`](https://github.com/keystonejs/keystone/commit/d69db9c017e51c53c95acbc22980a8f48fc60f2b), [`c049657`](https://github.com/keystonejs/keystone/commit/c0496576d30278565143192e7d289a5712fd7a1d), [`e899729`](https://github.com/keystonejs/keystone/commit/e8997291a3302e2dd813994c899feae4462d6e94), [`b0180ce`](https://github.com/keystonejs/keystone/commit/b0180cedec4e03308f5bcd0af1c7a7caa54bc915), [`761b28b`](https://github.com/keystonejs/keystone/commit/761b28bd70bcf5286cfaef0813321b4200785e47), [`6bd9674`](https://github.com/keystonejs/keystone/commit/6bd9674028014b7f4100d04010a998da892240a2), [`06d62bf`](https://github.com/keystonejs/keystone/commit/06d62bffca1f0a2febda38d142f1ff571d69c5ee), [`7756021`](https://github.com/keystonejs/keystone/commit/7756021bfe71a3b838b3c4629fc20c7be1a40b13), [`3d514cf`](https://github.com/keystonejs/keystone/commit/3d514cf2e267741924a2a8d4959311ff99365717), [`e899729`](https://github.com/keystonejs/keystone/commit/e8997291a3302e2dd813994c899feae4462d6e94), [`e899729`](https://github.com/keystonejs/keystone/commit/e8997291a3302e2dd813994c899feae4462d6e94), [`e758258`](https://github.com/keystonejs/keystone/commit/e7582584721c3434750a0e84428c131be24842ca), [`848e34a`](https://github.com/keystonejs/keystone/commit/848e34a9498f190df7b0c9b2fe44bd6fc922342a), [`2945611`](https://github.com/keystonejs/keystone/commit/2945611883527ae9b7454e6ecb58377fc9e2bf74)]:
  - @keystone-6/core@9.0.0
