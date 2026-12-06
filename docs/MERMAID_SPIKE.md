# Mermaid under the studio CSP — spike result (v0.3.2)

**Decision: do not vendor Mermaid.** The text-export path (`/api/er` → Copy /
Download `.mmd`) is the only Mermaid integration. The in-app renderer is our
own CSP-safe SVG implementation in `er.js` + `er-layout.js`.

## What was tested

Downloaded `mermaid@10.9.1` (`dist/mermaid.min.js`, 3,335,717 bytes) from
jsDelivr to a temporary folder on 2026-11-30. It was **not** added to `static/`,
not served, and not committed — the spike is source analysis against the
CSP the handler actually sends:

```
default-src 'self'; script-src 'self'; style-src 'self';
img-src 'self' data:; frame-ancestors 'none'
```

## Concrete breakages found

| Pattern | Occurrences | CSP effect |
|---|---|---|
| `document.createElement("style")` | 2 | injected `<style>` has no `'self'` source → **blocked** by `style-src 'self'` |
| `<style>` filled via `innerHTML` | in the same code path | needs `'unsafe-inline'` → **blocked**, and also violates our "no innerHTML with data" rule |
| `setAttribute("style", ...)` | 6 | inline style attributes are **blocked** by `style-src 'self'` |
| `.style.<prop> =` (CSSOM) | 90 | many are computed CSS text (e.g. `R.labelStyle.replace("color:","fill:")`) written as a single string |
| `innerHTML =` | 10 | SVG label injection; violates the CSP-safety policy even where a browser would allow it |

Two representative snippets from the minified bundle:

```js
// 1) style element injected for generated CSS
ne = document.createElement("style");
ne.innerHTML = ae;                    // generated CSS -> blocked by style-src 'self'
oe.insertBefore(ne, pe);

// 2) inline style attribute on an SVG text node
const ie = y.createElementNS("http://www.w3.org/2000/svg", "text");
ie.setAttribute("style", R.labelStyle.replace("color:", "fill:"));
```

Making these work would require `style-src 'self' 'unsafe-inline'`, which the
project rules forbid. There is no supported Mermaid configuration flag that
emits only `class=` attributes and external CSS; the CSS is generated at
runtime from the diagram.

## Result

- Mermaid is **not** vendored; no CSP relaxation was made.
- `/api/er` continues to return Mermaid text, so "Copy Mermaid" and
  "Download `.mmd`" remain available for use in external tools.
- The in-app diagram is rendered by ~300 lines of vanilla JS using SVG
  elements, `class=` attributes and theme tokens from `app.css`.
