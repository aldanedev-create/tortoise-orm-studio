"use strict";

/** shortcuts.js — pure matching + fuzzy search, tested without a DOM. */
const { describe, it } = require("node:test");
const assert = require("node:assert");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");

const SRC = path.resolve(__dirname, "../../src/tortoise_orm_studio/static/shortcuts.js");
function load() {
  const ctx = { console };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(SRC, "utf8"), ctx, { filename: "shortcuts.js" });
  return ctx.StudioShortcuts;
}
const S = load();

describe("shortcuts.js — typing guard", () => {
  it("ignores input, textarea, select and contenteditable", () => {
    for (const tagName of ["INPUT", "TEXTAREA", "SELECT"]) {
      assert.strictEqual(S.ignoreTyping({ tagName }), true, tagName);
    }
    assert.strictEqual(S.ignoreTyping({ tagName: "DIV", isContentEditable: true }), true);
  });

  it("allows shortcuts on normal elements and no target", () => {
    assert.strictEqual(S.ignoreTyping({ tagName: "BODY" }), false);
    assert.strictEqual(S.ignoreTyping(null), false);
  });
});

describe("shortcuts.js — normalisation", () => {
  it("lowercases plain keys", () => {
    assert.strictEqual(S.normalise({ key: "j" }), "j");
    assert.strictEqual(S.normalise({ key: "J", shiftKey: true }), "j");
    assert.strictEqual(S.normalise({ key: "?", shiftKey: true }), "?");
  });

  it("orders modifiers consistently", () => {
    assert.strictEqual(S.normalise({
      key: "K", ctrlKey: true, metaKey: true, altKey: true, shiftKey: true,
    }), "ctrl+meta+alt+k");
    // Shift is recorded for named keys (e.g. an arrow) where it is not implied.
    assert.strictEqual(S.normalise({ key: "ArrowUp", shiftKey: true }), "shift+arrowup");
  });

  it("accepts ctrl and meta for the palette", () => {
    const t = S.defaults();
    assert.strictEqual(S.match({ key: "k", ctrlKey: true }, t).action, "palette");
    assert.strictEqual(S.match({ key: "K", metaKey: true, shiftKey: true }, t).action, "palette");
  });
});

describe("shortcuts.js — matching", () => {
  it("matches each default single-key shortcut", () => {
    const t = S.defaults();
    for (const [key, action] of [["/", "search"], ["j", "down"], ["k", "up"],
                                 ["Enter", "open"], ["Escape", "close"], ["?", "help"]]) {
      assert.strictEqual(S.match({ key }, t).action, action, key);
    }
  });

  it("two-key chords wait for the second key", () => {
    const t = S.defaults();
    const first = S.match({ key: "g" }, t);
    assert.strictEqual(first.action, null);
    assert.strictEqual(first.pending, "g");
    const second = S.match({ key: "m" }, t, first.pending);
    assert.strictEqual(second.action, "models");
    assert.strictEqual(second.pending, null);
  });

  it("an unmatched key does not complete a chord", () => {
    const t = S.defaults();
    assert.strictEqual(S.match({ key: "x" }, t, "g").action, null);
  });

  it("unknown keys produce no action", () => {
    assert.strictEqual(S.match({ key: "F5" }, S.defaults()).action, null);
  });
});

describe("shortcuts.js — fuzzy search", () => {
  const commands = [
    { title: "models.Author" }, { title: "models.Book" },
    { title: "Open Playground" }, { title: "Toggle theme" }, { title: "ER diagram" },
  ];

  it("subsequence matching", () => {
    assert.ok(S.score("models.Author", "ma") >= 0);
    assert.strictEqual(S.score("models.Author", "zz"), -1);
  });

  it("empty query returns all in order", () => {
    assert.deepStrictEqual(S.search(commands, "").map(x => x.title), commands.map(x => x.title));
  });

  it("best match ranks first", () => {
    const r = S.search(commands, "plg");
    assert.strictEqual(r[0].title, "Open Playground");
  });

  it("respects the limit", () => {
    assert.strictEqual(S.search(commands, "o", 2).length, 2);
  });

  it("case-insensitive", () => {
    assert.strictEqual(S.search(commands, "ER")[0].title, "ER diagram");
  });

  it("word starts score higher than mid-word", () => {
    assert.ok(S.score("abc xyz", "x") > S.score("abc xyz", "b"),
      "word starts must outrank mid-word matches");
  });
});
