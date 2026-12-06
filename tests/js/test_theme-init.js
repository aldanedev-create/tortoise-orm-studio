"use strict";

/**
 * theme-init.js runs synchronously in <head> before first paint. It must set
 * `data-theme` from the stored choice (or leave it off for system) without
 * ever throwing, even when storage is unavailable — a flash of the wrong
 * theme is cosmetic, a broken page is not.
 */
const { describe, it } = require("node:test");
const assert = require("node:assert");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");

const SRC = path.resolve(__dirname, "../../src/tortoise_orm_studio/static/theme-init.js");

function makeWindow({ storage = "ok" } = {}) {
  const store = new Map();
  const localStorage = {
    getItem(k) {
      if (storage === "throw") throw new Error("SecurityError");
      return store.has(k) ? store.get(k) : null;
    },
    setItem(k, v) {
      if (storage === "throw") throw new Error("QuotaExceededError");
      store.set(k, String(v));
    },
    removeItem(k) {
      if (storage === "throw") throw new Error("SecurityError");
      store.delete(k);
    },
  };
  const win = { localStorage };
  win._dump = () => Object.fromEntries(store);
  return win;
}

function runInit(win, opts) {
  const doc = {
    documentElement: {
      setAttribute(k, v) { this[k] = v; },
      removeAttribute(k) { delete this[k]; },
    },
    querySelector: () => null,
  };
  win.document = doc;   // theme-init reads window.document, as in a browser
  const ctx = {
    window: win,
    document: doc,
    console,
    matchMedia: (q) => ({ matches: !!opts.dark, media: q }),
  };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(SRC, "utf8"), ctx, { filename: "theme-init.js" });
  return doc.documentElement;
}

describe("theme-init.js — pre-paint theme application", () => {
  it("applies a stored dark choice before paint", () => {
    const win = makeWindow();
    win.localStorage.setItem("studio.theme.v1", "dark");
    assert.strictEqual(runInit(win, { dark: false })["data-theme"], "dark");
  });

  it("applies a stored light choice even when the OS prefers dark", () => {
    const win = makeWindow();
    win.localStorage.setItem("studio.theme.v1", "light");
    assert.strictEqual(runInit(win, { dark: true })["data-theme"], "light");
  });

  it("leaves the attribute off for system", () => {
    const win = makeWindow();
    const el = runInit(win, { dark: true });
    assert.ok(!("data-theme" in el));
  });

  it("normalises a malformed stored value to system", () => {
    const win = makeWindow();
    win.localStorage.setItem("studio.theme.v1", "neon");
    const el = runInit(win, { dark: true });
    assert.ok(!("data-theme" in el));
  });

  it("does not throw when storage throws", () => {
    assert.doesNotThrow(() => runInit(makeWindow({ storage: "throw" }), { dark: true }));
  });

  it("does not throw when storage or matchMedia is absent", () => {
    const win = makeWindow();
    delete win.localStorage;
    const doc = { documentElement: { setAttribute() {}, removeAttribute() {} }, querySelector: () => null };
    win.document = doc;
    const ctx = { window: win, document: doc, console };
    vm.createContext(ctx);
    assert.doesNotThrow(() =>
      vm.runInContext(fs.readFileSync(SRC, "utf8"), ctx, { filename: "theme-init.js" }));
  });
});
