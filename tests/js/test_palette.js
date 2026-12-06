"use strict";

/** palette.js — command list building + jsdom rendering and keyboard nav. */
const { describe, it } = require("node:test");
const assert = require("node:assert");
const { loadWithDOM } = require("./helpers/load");

function fresh() {
  return loadWithDOM("palette.js", undefined, { preload: ["shortcuts.js"] });
}
const SCHEMA = {
  read_only: false, connections: ["default"],
  limits: { default_page_size: 25, max_page_size: 200, max_bulk: 3 },
  models: [
    { key: "models.Author", fields: [], relations: [], list_display: [], search_fields: [], filter_paths: {},
      app: "models", name: "Author", table: "a", pk: "id" },
    { key: "models.Book", fields: [], relations: [], list_display: [], search_fields: [], filter_paths: {},
      app: "models", name: "Book", table: "b", pk: "id" },
  ],
};

describe("palette.js — commands", () => {
  it("lists every model and the core actions", () => {
    const { window } = fresh();
    const cmds = window.StudioPalette.commands(SCHEMA);
    const titles = cmds.map(c => c.title);
    assert.ok(titles.includes("models.Author"));
    assert.ok(titles.includes("models.Book"));
    for (const a of ["New row", "Open query playground", "Open ER diagram",
                     "Open migrations", "Open audit log", "Toggle theme"]) {
      assert.ok(titles.includes(a), a);
    }
  });

  it("null schema still offers actions", () => {
    const { window } = fresh();
    assert.ok(window.StudioPalette.commands(null).length >= 6);
  });

  it("hides saved views entry unless flagged", () => {
    const { window } = fresh();
    assert.ok(!window.StudioPalette.commands(SCHEMA).some(c => c.id === "views"));
    assert.ok(window.StudioPalette.commands(SCHEMA, { hasSavedViews: true }).some(c => c.id === "views"));
  });

  it("filter uses fuzzy search", () => {
    const { window } = fresh();
    const cmds = window.StudioPalette.commands(SCHEMA);
    const found = window.StudioPalette.filter(cmds, "play");
    assert.strictEqual(found[0].title, "Open query playground");
  });

  it("empty query returns all commands", () => {
    const { window } = fresh();
    const cmds = window.StudioPalette.commands(SCHEMA);
    assert.strictEqual(window.StudioPalette.filter(cmds, "").length, cmds.length);
  });
});

describe("palette.js — rendering", () => {
  it("renders a dialog with a search input and options", () => {
    const { window } = fresh();
    const cmds = window.StudioPalette.commands(SCHEMA);
    const el = window.StudioPalette.render(cmds, { onRun() {} });
    assert.strictEqual(el.getAttribute("role"), "dialog");
    assert.ok(el.querySelector(".palette-input"));
    assert.ok(el.querySelectorAll(".palette-item").length > 0);
  });

  it("never uses inline styles or x-html", () => {
    const { window } = fresh();
    const el = window.StudioPalette.render(window.StudioPalette.commands(SCHEMA), { onRun() {} });
    assert.strictEqual(el.querySelector("[style]"), null);
    assert.strictEqual(el.innerHTML.includes("onclick"), false);
  });

  it("typing filters the list", () => {
    const { window } = fresh();
    const el = window.StudioPalette.render(window.StudioPalette.commands(SCHEMA), { onRun() {} });
    const input = el.querySelector(".palette-input");
    input.value = "play";
    input.dispatchEvent(new window.Event("input", { bubbles: true }));
    assert.strictEqual(el.querySelectorAll(".palette-item").length, 1);
    assert.match(el.querySelector(".palette-title").textContent, /playground/);
  });

  it("Enter runs the highlighted command", () => {
    const { window } = fresh();
    const ran = [];
    const el = window.StudioPalette.render(window.StudioPalette.commands(SCHEMA),
      { onRun: c => ran.push(c.id) });
    const input = el.querySelector(".palette-input");
    input.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    assert.strictEqual(ran.length, 1);
  });

  it("ArrowDown + Enter runs a different command", () => {
    const { window } = fresh();
    const ran = [];
    const cmds = window.StudioPalette.commands(SCHEMA);
    const el = window.StudioPalette.render(cmds, { onRun: c => ran.push(c.id) });
    const input = el.querySelector(".palette-input");
    input.dispatchEvent(new window.KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
    input.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    assert.strictEqual(ran[0], cmds[1].id);
  });

  it("Escape calls onClose", () => {
    const { window } = fresh();
    let closed = 0;
    const el = window.StudioPalette.render(window.StudioPalette.commands(SCHEMA),
      { onRun() {}, onClose: () => { closed++; } });
    el.querySelector(".palette-input").dispatchEvent(
      new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    assert.strictEqual(closed, 1);
  });

  it("shows 'No matches' for a query with no results", () => {
    const { window } = fresh();
    const el = window.StudioPalette.render(window.StudioPalette.commands(SCHEMA), { onRun() {} });
    const input = el.querySelector(".palette-input");
    input.value = "zzzznope";
    input.dispatchEvent(new window.Event("input", { bubbles: true }));
    assert.match(el.querySelector(".palette-empty").textContent, /No matches/);
  });
});
