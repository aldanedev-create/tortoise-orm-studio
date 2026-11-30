"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert");
const { loadWithDOM } = require("./helpers/load");

function fresh() {
  return loadWithDOM("audit.js");
}

const sample = {
  available: true,
  items: [
    { id: 1, action: "create", model: "models.Author", pk: "1",
      before: null, after: { name: "Ann", age: 30 }, actor: "alice", at: "2026-11-29T10:00:00" },
    { id: 2, action: "update", model: "models.Author", pk: "1",
      before: { name: "Ann" }, after: { name: "Ann2" }, actor: "bob", at: "2026-11-29T10:01:00" },
    { id: 3, action: "delete", model: "models.Author", pk: "1",
      before: { name: "Ann2" }, after: null, actor: null, at: "2026-11-29T10:02:00" },
  ],
  total: 3,
  page: 1,
  limit: 50,
};

describe("audit.js — load", () => {
  it("attaches StudioAudit to window", () => {
    const { window } = fresh();
    assert.ok(window.StudioAudit);
    assert.strictEqual(typeof window.StudioAudit.render, "function");
  });
});

describe("audit.js — render", () => {
  it("null → loading", () => {
    const { window } = fresh();
    const el = window.StudioAudit.render(null);
    assert.match(el.textContent, /Loading/);
  });

  it("available=false → hint", () => {
    const { window } = fresh();
    const el = window.StudioAudit.render({ available: false, items: [], total: 0, page: 1, limit: 50 });
    assert.match(el.textContent, /Audit log is not enabled/);
    assert.match(el.textContent, /studio\.core\.audit/);
  });

  it("empty items → 'No audit entries'", () => {
    const { window } = fresh();
    const el = window.StudioAudit.render({ available: true, items: [], total: 0, page: 1, limit: 50 });
    assert.match(el.textContent, /No audit entries/);
  });

  it("renders one row per entry", () => {
    const { window } = fresh();
    const el = window.StudioAudit.render(sample);
    assert.strictEqual(el.querySelectorAll(".audit-row").length, 3);
  });

  it("action cells have kind class", () => {
    const { window } = fresh();
    const el = window.StudioAudit.render(sample);
    assert.ok(el.querySelector(".audit-action-create"));
    assert.ok(el.querySelector(".audit-action-update"));
    assert.ok(el.querySelector(".audit-action-delete"));
  });

  it("detail row is hidden initially", () => {
    const { window } = fresh();
    const el = window.StudioAudit.render(sample);
    const detail = el.querySelector(".audit-detail");
    assert.ok(detail);
    assert.strictEqual(detail.style.display, "none");
  });

  it("click expand shows detail", () => {
    const { window } = fresh();
    const el = window.StudioAudit.render(sample);
    const btn = el.querySelector(".audit-expand");
    btn.click();
    const detail = el.querySelector(".audit-detail");
    assert.strictEqual(detail.style.display, "");
  });

  it("detail shows before + after JSON", () => {
    const { window } = fresh();
    const el = window.StudioAudit.render(sample);
    const details = el.querySelectorAll(".audit-detail .audit-json");
    assert.ok(details.length >= 1);
    assert.match(details[0].textContent, /\{/);
  });

  it("footer shows total + page", () => {
    const { window } = fresh();
    const el = window.StudioAudit.render(sample);
    assert.match(el.querySelector(".audit-footer").textContent, /3 entries/);
    assert.match(el.querySelector(".audit-footer").textContent, /page 1 \/ 1/);
  });

  it("onPageChange fires on Next click", () => {
    const { window } = fresh();
    let nextPage = null;
    const big = { ...sample, total: 200, limit: 50, page: 1 };
    const el = window.StudioAudit.render(big, { onPageChange: (p) => { nextPage = p; } });
    const btns = el.querySelectorAll(".audit-footer button");
    assert.strictEqual(btns.length, 2);
    btns[1].click();  // Next
    assert.strictEqual(nextPage, 2);
  });

  it("onPageChange fires on Prev click when page > 1", () => {
    const { window } = fresh();
    let prevPage = null;
    const mid = { ...sample, total: 200, limit: 50, page: 2 };
    const el = window.StudioAudit.render(mid, { onPageChange: (p) => { prevPage = p; } });
    const btns = el.querySelectorAll(".audit-footer button");
    btns[0].click();  // Prev
    assert.strictEqual(prevPage, 1);
  });

  it("no pagination buttons without onPageChange", () => {
    const { window } = fresh();
    const el = window.StudioAudit.render(sample);
    assert.strictEqual(el.querySelectorAll(".audit-footer button").length, 0);
  });
});
