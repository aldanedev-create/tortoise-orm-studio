# Vendored CDN dependencies

The docs site loads six libraries from a CDN. Every version is pinned and at
least 14 days old as of the date checked, and every `<script>` tag carries an
SRI `integrity` hash computed from the actual downloaded bytes with
`openssl dgst -sha384 -binary | openssl base64 -A`. No other third-party
script, font, stylesheet or tracker is loaded.

| Purpose | Library | Exact URL | Version | Published | Bytes | Integrity |
|---|---|---|---|---|---|---|
| UI state, router, theme | `@alpinejs/csp` | `https://cdn.jsdelivr.net/npm/@alpinejs/csp@3.17.5/dist/cdn.min.js` | 3.17.5 | 2026-10-20 | 72242 | `sha384-Q4UOujiwqAb/jTt3ki4pdkETk4I3rIFQX8h271PLI41okj/YIKY7IQQFMw73wkrX` |
| Markdown → HTML | `marked` | `https://cdnjs.cloudflare.com/ajax/libs/marked/18.2.1/lib/marked.umd.min.js` | 18.2.1 | 2026-11-16 | 51471 | `sha384-NPhSwjiW07eKUoqQvJT/mDe0KCLUa6lpLjtt3abyNDpuXjTg/+iuV63FEw6cwQ2s` |
| Sanitise HTML | `DOMPurify` | `https://cdnjs.cloudflare.com/ajax/libs/dompurify/3.5.0/purify.min.js` | 3.5.0 | 2026-11-22 | 30839 | `sha384-DOUwTXbuiiQxlONuue5N42674XXDfjIJ/LTPtJMZ2ZV1Ir4NRQ3OnM/yM505YQAc` |
| Code highlighting | `highlight.js` | `https://cdnjs.cloudflare.com/ajax/libs/highlight.js/11.12.0/highlight.min.js` | 11.12.0 | 2026-08-12 | 129254 | `sha384-wjfDDhOPPdjtva8vWBhWeVprSpmxisEu5aYT3q1JyACqXpdKpo3PWZTMVq24MBix` |
| Client-side search | `MiniSearch` | `https://cdnjs.cloudflare.com/ajax/libs/minisearch/7.2.0/umd/index.min.js` | 7.2.0 | 2025-09-16 | 18191 | `sha384-BBPl1/SWgXzM1w/FJf+q9sTO2wfwOyJnojOJ2mJRKjXzLLnUwnPWcJsVfzlqLvsU` |
| Landing hero | `three.js` | `https://cdnjs.cloudflare.com/ajax/libs/three.js/0.160.1/three.min.js` | 0.160.1 | 2023-12-26 | 669884 | `sha384-qOkzR5Ke/XkQxuGVJ9hpFEpDlcoLtWwVYhnJf06cLIZa2vaIptSqaubivErzmD5O` |

**Date checked:** 2026-12-06. Versions were chosen from the npm registry as
the newest release at least 14 days before that date. The `three.js` UMD build
(`three.min.js`) was removed after 0.160.x, so 0.160.1 is the newest version
that still ships a classic script whose SRI hash is stable.

## Deviations from the plan

- **highlight.js** is loaded as the UMD `highlight.min.js` bundle from cdnjs,
  which includes core plus the common languages (Python, Bash, JSON,
  JavaScript, SQL, INI/TOML, Diff and more) in one static, SRI-stable file.
  A core-only classic-script build is not published on cdnjs; the core file in
  the npm package is CommonJS and the cdnjs `es/core.min.js` is an ES module,
  whose SRI coverage differs under a classic-script CSP. Chosen deliberately.
- **Alpine** uses the `@alpinejs/csp` build from jsDelivr (not vendored, because
  the docs site is served from GitHub Pages and is separate from the app).
  Its `x-html` directive is disabled by design — the site never inserts raw
  rendered Markdown with `x-html`; it uses DOM APIs instead.

## CSP

`index.html` carries this meta policy (GitHub Pages cannot set headers):

```
default-src 'none';
script-src 'self' https://cdnjs.cloudflare.com https://cdn.jsdelivr.net;
style-src 'self';
img-src 'self' data:;
font-src 'self';
connect-src 'self';
base-uri 'self';
form-action 'none';
```

No library required `unsafe-inline` or `unsafe-eval`.

## Upgrading

1. Confirm the new version is at least 14 days old (`npm view <pkg> time`).
2. Download the exact file with `curl -fsSL`.
3. Recompute `openssl dgst -sha384 -binary <file> | openssl base64 -A`.
4. Update the `<script>` tag in `index.html` (version + integrity) and this
   table. `tests/test_docs.py` fails if they disagree.
