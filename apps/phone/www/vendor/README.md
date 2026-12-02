# Vendored crypto for the phone

The phone's control channel needs HMAC-SHA256, HKDF-SHA256 and XSalsa20-Poly1305. WebCrypto has no XSalsa20-Poly1305, and `crypto.subtle` does not exist on a plain-HTTP LAN page, so the phone ships these builds instead. There is no bundler and no import map: the files load as ES modules straight from this folder.

| Folder | Package | Version | Licence | Files the phone loads |
|---|---|---|---|---|
| `noble-hashes-1.8.0/` | `@noble/hashes` | 1.8.0 | MIT (`LICENSE` in the folder) | `hmac.js`, `hkdf.js`, `sha2.js`, and what they import: `_md.js`, `_u64.js`, `utils.js`, `crypto.js` |
| `noble-ciphers-1.3.0/` | `@noble/ciphers` | 1.3.0 | MIT (`LICENSE` in the folder) | `salsa.js` (`xsalsa20poly1305`), and what it imports: `_arx.js`, `_poly1305.js`, `utils.js` |

These are the same versions `packages/relay-core` uses on the host. `packages/relay-core/test/vectors.json` holds the expected proofs, session keys and sealed bytes, and `apps/phone/src/secure-channel.test.ts` checks this module against them.

`apps/phone/www/secure-channel.js` is the only file outside this folder that imports them.

## Changes from the npm package

Only two changes were made, so the copy can be checked against the tarball:

1. `noble-hashes-1.8.0/utils.js` imports `./crypto.js` instead of `@noble/hashes/crypto`, because the page has no import map. `crypto.js` is copied from the package's `esm/` folder.
2. The `//# sourceMappingURL=` lines are removed and the `.js.map` files are not shipped. The phone does not need them, and without the source files they only add warnings to test runs.

Everything else is byte-for-byte the package's `esm/` build.

## Updating

1. Download the tarballs with `npm pack @noble/hashes@<version>` and `npm pack @noble/ciphers@<version>` in a scratch folder outside the repo, and extract them.
2. Copy the `esm/*.js` files listed above into the matching folder here, and copy `LICENSE` too.
3. Re-apply the two changes above.
4. Run `pnpm exec vitest run apps/phone/src/secure-channel.test.ts packages/relay-core/src/vectors.test.ts`. Both must pass.
5. If the version changed, also move `packages/relay-core` to the same version, rebuild its vectors with `packages/relay-core/test/make-vectors.mjs`, and rename the folder.
