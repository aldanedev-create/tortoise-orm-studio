"use strict";

/** a11y.js — focus trap, save/return, focusables and reduced motion (jsdom). */
const { describe, it } = require("node:test");
const assert = require("node:assert");
const { loadWithDOM } = require("./helpers/load");

/** Normalise cross-realm vm arrays/objects before deep comparison. */
function same(actual, expected, msg) {
  assert.deepStrictEqual(JSON.parse(JSON.stringify(actual)), expected, msg);
}

function env(html) {
  const e = loadWithDOM("a11y.js", html || `<!doctype html><html><body>
    <button id="outside">outside</button>
    <div id="dialog" role="dialog" tabindex="-1">
      <button id="first">first</button>
      <input id="mid" type="text">
      <button id="last">last</button>
      <button id="disabled" disabled>disabled</button>
      <a id="hidden" href="#" aria-hidden="true">hidden</a>
    </div>
  </body></html>`);
  return { ...e, A: e.window.StudioA11y };
}

describe("a11y.js — focusable discovery", () => {
  it("finds enabled controls in DOM order and skips disabled/aria-hidden", () => {
    const { document, A } = env();
    const items = A.focusable(document.getElementById("dialog"));
    const ids = items.map((x) => x.id);
    same(ids, ["first", "mid", "last"]);
  });

  it("returns [] for a missing root", () => {
    const { A } = env();
    same(A.focusable(null), []);
  });
});

describe("a11y.js — focus save and return", () => {
  it("saves the active element and restores it", () => {
    const { document, A } = env();
    const outside = document.getElementById("outside");
    outside.focus();
    assert.strictEqual(A.saveFocus(), outside);
    const first = document.getElementById("first");
    first.focus();
    assert.strictEqual(document.activeElement, first);
    assert.strictEqual(A.restoreFocus(outside), true);
    assert.strictEqual(document.activeElement, outside);
  });

  it("does not restore a detached node", () => {
    const { document, A } = env();
    const detached = document.createElement("button");
    assert.strictEqual(A.restoreFocus(detached), false);
    assert.strictEqual(A.restoreFocus(null), false);
  });

  it("saveFocus ignores the body", () => {
    const { A } = env();
    assert.strictEqual(A.saveFocus(), null);
  });
});

describe("a11y.js — Tab focus trap", () => {
  it("wraps forward from the last control to the first", () => {
    const { document, A } = env();
    const dialog = document.getElementById("dialog");
    document.getElementById("last").focus();
    const handled = A.trapFocus(dialog, { key: "Tab", shiftKey: false });
    assert.strictEqual(handled, true);
    assert.strictEqual(document.activeElement.id, "first");
  });

  it("wraps backward from the first control to the last", () => {
    const { document, A } = env();
    const dialog = document.getElementById("dialog");
    document.getElementById("first").focus();
    const handled = A.trapFocus(dialog, { key: "Tab", shiftKey: true });
    assert.strictEqual(handled, true);
    assert.strictEqual(document.activeElement.id, "last");
  });

  it("does not interfere with a Tab in the middle", () => {
    const { document, A } = env();
    const dialog = document.getElementById("dialog");
    document.getElementById("mid").focus();
    assert.strictEqual(A.trapFocus(dialog, { key: "Tab", shiftKey: false }), false);
  });

  it("ignores non-Tab keys", () => {
    const { document, A } = env();
    assert.strictEqual(A.trapFocus(document.getElementById("dialog"), { key: "Escape" }), false);
  });

  it("focuses the container itself when there are no focusables", () => {
    const { document, A } = env(`<!doctype html><html><body><div id="empty" tabindex="-1"></div></body></html>`);
    const empty = document.getElementById("empty");
    assert.strictEqual(A.trapFocus(empty, { key: "Tab", shiftKey: false }), true);
    assert.strictEqual(document.activeElement.id, "empty");
  });
});

describe("a11y.js — reduced motion", () => {
  it("reports false when matchMedia is absent or does not match", () => {
    const { A } = env();
    assert.strictEqual(A.reducedMotion(), false);
  });
});
