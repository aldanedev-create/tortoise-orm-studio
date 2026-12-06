"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert");
const { loadWithDOM } = require("./helpers/load");

/** Build a fetch stub returning the given page of items. */
function fetchStub(items, total) {
  return function () {
    return Promise.resolve({
      ok: true,
      status: 200,
      json: () => Promise.resolve({
        items: items || [],
        total: total === undefined ? (items || []).length : total,
        page: 1, limit: 20,
      }),
    });
  };
}

/** Wait one macrotask so the async load() completes. */
function tick() { return new Promise((r) => setTimeout(r, 20)); }

function loadPickers(options) {
  const env = loadWithDOM("pickers.js", undefined, options);
  return { P: env.window.StudioPicker, env };
}

// ───────────────────────── load ─────────────────────────

describe("pickers.js — load", () => {
  it("attaches StudioPicker to window", () => {
    const { P } = loadPickers();
    assert.ok(P);
    assert.strictEqual(typeof P.request, "function");
  });
});

// ───────────────────────── single-select mode ─────────────────────────

describe("pickers.js — single-select", () => {
  it("adds overlay + modal to body", () => {
    const { P, env } = loadPickers();
    P.request({ model: "models.Author" });
    const overlay = env.document.querySelector(".picker-overlay");
    const modal = env.document.querySelector(".picker-modal");
    assert.ok(overlay);
    assert.ok(modal);
  });

  it("modal header includes field label", () => {
    const { P, env } = loadPickers();
    P.request({ model: "models.Author", label: "author" });
    const h3 = env.document.querySelector(".picker-header h3");
    assert.match(h3.textContent, /author/);
  });

  it("modal has search input and footer", () => {
    const { P, env } = loadPickers();
    P.request({ model: "models.Author" });
    assert.ok(env.document.querySelector(".picker-search"));
    assert.ok(env.document.querySelector(".picker-footer"));
  });

  it("renders rows from API", async () => {
    const { P, env } = loadPickers({
      fetch: fetchStub([{ _pk: 1, name: "Ann" }, { _pk: 2, name: "Bob" }]),
    });
    P.request({ model: "models.Author" });
    await tick();
    const rows = env.document.querySelectorAll(".picker-row");
    assert.strictEqual(rows.length, 2);
  });

  it("clicking row fires onSelect + closes modal", async () => {
    const { P, env } = loadPickers({
      fetch: fetchStub([{ _pk: 7, name: "Ann" }]),
    });
    let picked;
    P.request({ model: "models.Author", onSelect: (pk) => { picked = pk; } });
    await tick();
    const row = env.document.querySelector(".picker-row");
    row.click();
    assert.strictEqual(picked, 7);
    assert.strictEqual(env.document.querySelector(".picker-overlay"), null);
  });

  it("onSelect NOT fired on close", async () => {
    const { P, env } = loadPickers({ fetch: fetchStub([{ _pk: 1 }]) });
    let picked = "untouched";
    let cancelled = false;
    P.request({ model: "models.Author", onSelect: (pk) => { picked = pk; }, onCancel: () => { cancelled = true; } });
    await tick();
    env.document.querySelector(".picker-close").click();
    assert.strictEqual(picked, "untouched");
    assert.strictEqual(cancelled, true);
  });

  it("Escape closes modal + fires onCancel", () => {
    const { P, env } = loadPickers();
    let cancelled = false;
    P.request({ model: "models.Author", onCancel: () => { cancelled = true; } });
    const ev = new env.window.KeyboardEvent("keydown", { key: "Escape" });
    env.document.dispatchEvent(ev);
    assert.strictEqual(env.document.querySelector(".picker-overlay"), null);
    assert.strictEqual(cancelled, true);
  });

  it("empty result shows 'No results'", async () => {
    const { P, env } = loadPickers({ fetch: fetchStub([]) });
    P.request({ model: "models.Author" });
    await tick();
    assert.match(env.document.querySelector(".picker-empty").textContent, /No results/);
  });

  it("API error shows picker-error", async () => {
    const { P, env } = loadPickers({
      fetch: () => Promise.resolve({
        ok: false, status: 500,
        json: () => Promise.resolve({ error: { message: "boom" } }),
      }),
    });
    P.request({ model: "models.Author" });
    await tick();
    assert.ok(env.document.querySelector(".picker-error"));
  });
});

// ───────────────────────── multi-select mode ─────────────────────────

describe("pickers.js — multi-select", () => {
  it("rows have checkboxes", async () => {
    const { P, env } = loadPickers({ fetch: fetchStub([{ _pk: 1, name: "Ann" }]) });
    P.request({ model: "models.Author", multiSelect: true });
    await tick();
    assert.ok(env.document.querySelector(".picker-row input[type=checkbox]"));
  });

  it("Confirm button appears", async () => {
    const { P, env } = loadPickers({ fetch: fetchStub([{ _pk: 1 }]) });
    P.request({ model: "models.Author", multiSelect: true });
    await tick();
    assert.ok(env.document.querySelector(".picker-confirm"));
  });

  it("selecting rows + Confirm fires onConfirm with pks", async () => {
    const { P, env } = loadPickers({
      fetch: fetchStub([{ _pk: 1 }, { _pk: 2 }, { _pk: 3 }]),
    });
    let confirmed = null;
    P.request({ model: "models.Author", multiSelect: true, onConfirm: (pks) => { confirmed = pks; } });
    await tick();
    const rows = env.document.querySelectorAll(".picker-row");
    rows[0].click();
    rows[2].click();
    env.document.querySelector(".picker-confirm").click();
    assert.deepStrictEqual(structuredClone(confirmed).sort(), ["1", "3"]);
  });

  it("preselect marks rows as selected", async () => {
    const { P, env } = loadPickers({ fetch: fetchStub([{ _pk: 1 }, { _pk: 2 }]) });
    P.request({ model: "models.Author", multiSelect: true, preselect: [2] });
    await tick();
    const selected = env.document.querySelectorAll(".picker-row.selected");
    assert.strictEqual(selected.length, 1);
    assert.strictEqual(selected[0].getAttribute("data-pk"), "2");
  });
});


describe("pickers.js — accessibility (focus trap + return)", () => {
  function loadWithA11y(options) {
    const env = loadWithDOM("pickers.js", undefined, {
      preload: ["a11y.js"],
      fetch: (options && options.fetch) || fetchStub([{ _pk: 1, name: "Ann" }]),
    });
    return { P: env.window.StudioPicker, env };
  }

  it("modal has dialog role and aria-modal", () => {
    const { P, env } = loadWithA11y();
    P.request({ model: "models.Author" });
    const modal = env.document.querySelector(".picker-modal");
    assert.strictEqual(modal.getAttribute("role"), "dialog");
    assert.strictEqual(modal.getAttribute("aria-modal"), "true");
    assert.ok(modal.getAttribute("aria-label"));
  });

  it("restores focus to the opener when closed", () => {
    const { P, env } = loadWithA11y();
    const opener = env.document.createElement("button");
    env.document.body.appendChild(opener);
    opener.focus();
    P.request({ model: "models.Author" });
    assert.notStrictEqual(env.document.activeElement, opener, "picker focuses its own search");
    // Escape closes and should return focus.
    env.document.dispatchEvent(new env.window.KeyboardEvent("keydown", { key: "Escape" }));
    assert.strictEqual(env.document.activeElement, opener);
  });

  it("traps Tab inside the modal", async () => {
    const { P, env } = loadWithA11y();
    P.request({ model: "models.Author" });
    await tick();
    const modal = env.document.querySelector(".picker-modal");
    const focusables = Array.from(modal.querySelectorAll("button,input")).filter(
      (el) => !el.disabled
    );
    assert.ok(focusables.length >= 1);
    // Focus the last focusable and press Tab: should wrap to the first.
    const last = focusables[focusables.length - 1];
    last.focus();
    const ev = new env.window.KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true });
    env.document.dispatchEvent(ev);
    // Either focus wrapped to first, or the event was prevented (single item).
    assert.ok(env.document.activeElement === focusables[0] || ev.defaultPrevented);
  });
});
