"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert");
const { loadWithDOM } = require("./helpers/load");

function fresh() {
  return loadWithDOM("migrations.js");
}

describe("migrations.js — load", () => {
  it("attaches StudioMigrations to window", () => {
    const { window } = fresh();
    assert.ok(window.StudioMigrations);
    assert.strictEqual(typeof window.StudioMigrations.render, "function");
  });
});

describe("migrations.js — render", () => {
  it("null → loading placeholder", () => {
    const { window } = fresh();
    const el = window.StudioMigrations.render(null);
    assert.match(el.textContent, /Loading/);
  });

  it("not available → install hint", () => {
    const { window } = fresh();
    const el = window.StudioMigrations.render({
      available: false, applied: [], pending: [], connection: null, migrations_dir: null,
    });
    assert.match(el.textContent, /No aerich table/);
    assert.match(el.textContent, /aerich init-db/);
  });

  it("available → shows applied table", () => {
    const { window } = fresh();
    const el = window.StudioMigrations.render({
      available: true, connection: "default",
      applied: [{ app: "models", version: "0" }, { app: "models", version: "1" }],
      pending: [], migrations_dir: "migrations",
    });
    assert.ok(el.querySelector(".migrations-table.applied"));
    assert.match(el.textContent, /Applied \(2\)/);
  });

  it("available + pending → pending table shown", () => {
    const { window } = fresh();
    const el = window.StudioMigrations.render({
      available: true, connection: "default",
      applied: [{ app: "models", version: "0" }],
      pending: [{ app: "models", version: "1", file: "1.sql" }],
      migrations_dir: "migrations",
    });
    assert.ok(el.querySelector(".migrations-table.pending"));
    assert.match(el.textContent, /Pending \(1\)/);
    assert.match(el.textContent, /1\.sql/);
  });

  it("available + no pending → 'no pending' message", () => {
    const { window } = fresh();
    const el = window.StudioMigrations.render({
      available: true, connection: "default",
      applied: [{ app: "models", version: "0" }],
      pending: [], migrations_dir: "migrations",
    });
    assert.match(el.textContent, /No pending migrations/);
  });

  it("shows connection name when present", () => {
    const { window } = fresh();
    const el = window.StudioMigrations.render({
      available: true, connection: "analytics",
      applied: [{ app: "models", version: "0" }],
      pending: [], migrations_dir: null,
    });
    assert.match(el.textContent, /analytics/);
  });

  it("shows migrations_dir when present", () => {
    const { window } = fresh();
    const el = window.StudioMigrations.render({
      available: true, connection: "default",
      applied: [], pending: [], migrations_dir: "migrations",
    });
    assert.match(el.textContent, /migrations/);
  });
});

describe("migrations.js — dedicated pending endpoint", () => {
  it("renders a pending badge from the /pending response", () => {
    const { window } = fresh();
    const info = {
      available: true, connection: "default",
      applied: [{ app: "models", version: "0" }],
      pending: [], migrations_dir: "migrations",
    };
    const pending = {
      available: true, connection: "default",
      pending: [{ app: "models", version: "1", file: "1.sql" },
                { app: "models", version: "2", file: "2.sql" }],
    };
    const el = window.StudioMigrations.render(info, pending);
    const badge = el.querySelector(".migrations-pending-badge");
    assert.ok(badge);
    assert.match(badge.textContent, /2 pending/);
  });

  it("badge is absent when no pending response is supplied", () => {
    const { window } = fresh();
    const el = window.StudioMigrations.render({
      available: true, connection: "default", applied: [], pending: [], migrations_dir: null,
    });
    assert.strictEqual(el.querySelector(".migrations-pending-badge"), null);
  });

  it("badge says 'up to date' for an empty pending list", () => {
    const { window } = fresh();
    const el = window.StudioMigrations.render({
      available: true, connection: "default", applied: [], pending: [], migrations_dir: null,
    }, { available: true, connection: "default", pending: [] });
    assert.match(el.querySelector(".migrations-pending-badge").textContent, /up to date/);
  });
});
