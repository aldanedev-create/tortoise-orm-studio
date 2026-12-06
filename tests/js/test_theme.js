"use strict";

const { describe, it, beforeEach } = require("node:test");
const assert = require("node:assert");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");

const STATIC = path.resolve(__dirname, "../../src/tortoise_orm_studio/static");

/** A minimal window with a controllable localStorage. */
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
    _dump: () => Object.fromEntries(store),
  };
  const win = { localStorage };
  win._dump = () => Object.fromEntries(store);
  return win;
}

function load(win) {
  const ctx = { window: win, console };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(STATIC, "theme.js"), "utf8"), ctx, { filename: "theme.js" });
  return win.StudioTheme;
}

describe("theme.js — normalisation", () => {
  it("accepts the three known choices", () => {
    const T = load(makeWindow());
    for (const v of ["light", "dark", "system"]) assert.strictEqual(T.normalize(v), v);
  });

  it("falls back to system for anything else", () => {
    const T = load(makeWindow());
    for (const v of [null, undefined, "", "auto", "blue", 42, {}, []]) {
      assert.strictEqual(T.normalize(v), "system", "input " + JSON.stringify(v));
    }
  });

  it("is case-insensitive for stored values", () => {
    const T = load(makeWindow());
    assert.strictEqual(T.normalize(" Dark "), "dark");
  });
});

describe("theme.js — what to paint", () => {
  it("explicit light/dark resolve to themselves", () => {
    const T = load(makeWindow());
    assert.strictEqual(T.resolve("light", true), "light");
    assert.strictEqual(T.resolve("dark", false), "dark");
  });

  it("system follows the OS media query", () => {
    const T = load(makeWindow());
    assert.strictEqual(T.resolve("system", true), "dark");
    assert.strictEqual(T.resolve("system", false), "light");
  });

  it("an explicit choice wins over the OS", () => {
    const T = load(makeWindow());
    assert.strictEqual(T.resolve("light", true), "light");
    assert.strictEqual(T.resolve("dark", false), "dark");
  });

  it("the attribute is omitted for system so CSS can decide", () => {
    const T = load(makeWindow());
    assert.strictEqual(T.attributeFor("system"), null);
    assert.strictEqual(T.attributeFor("light"), "light");
    assert.strictEqual(T.attributeFor("dark"), "dark");
  });

  it("cycles light -> dark -> system -> light", () => {
    const T = load(makeWindow());
    assert.strictEqual(T.next("light"), "dark");
    assert.strictEqual(T.next("dark"), "system");
    assert.strictEqual(T.next("system"), "light");
  });
});

describe("theme.js — storage", () => {
  it("round-trips a saved choice", () => {
    const win = makeWindow();
    const T = load(win);
    T.save("dark");
    assert.strictEqual(T.load(), "dark");
    assert.strictEqual(win._dump()[T.KEY], "dark");
  });

  it("defaults to system with nothing stored", () => {
    const T = load(makeWindow());
    assert.strictEqual(T.load(), "system");
  });

  it("ignores a corrupted stored value", () => {
    const win = makeWindow();
    win.localStorage.setItem("studio.theme.v1", "\u0000not-a-theme");
    const T = load(win);
    assert.strictEqual(T.load(), "system");
  });

  it("survives a storage that throws (Safari private mode)", () => {
    const T = load(makeWindow({ storage: "throw" }));
    assert.doesNotThrow(() => T.load());
    assert.strictEqual(T.load(), "system");
    assert.doesNotThrow(() => T.save("dark"));
  });

  it("survives storage being absent altogether", () => {
    const win = {};
    const T = load(win);
    assert.strictEqual(T.load(), "system");
    assert.doesNotThrow(() => T.save("light"));
  });
});

describe("theme.js — applying to a document", () => {
  function fakeDoc() {
    /** @type {any} */
    const root = {
      attrs: /** @type {Record<string,string>} */ ({}),
      setAttribute(k, v) {
        this.attrs[k] = v;
      },
      removeAttribute(k) {
        delete this.attrs[k];
      },
    };
    return { documentElement: root };
  }

  it("sets data-theme for an explicit choice", () => {
    const doc = fakeDoc();
    const T = load(makeWindow());
    T.apply(doc, "dark");
    assert.strictEqual(doc.documentElement.attrs["data-theme"], "dark");
  });

  it("removes data-theme for system", () => {
    const doc = fakeDoc();
    const T = load(makeWindow());
    T.apply(doc, "dark");
    T.apply(doc, "system");
    assert.ok(!("data-theme" in doc.documentElement.attrs));
  });
});
