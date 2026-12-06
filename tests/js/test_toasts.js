"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert");
const { loadWithDOM } = require("./helpers/load");

function fresh() {
  return loadWithDOM("toasts.js");
}

describe("toasts.js — load", () => {
  it("attaches StudioToasts to window", () => {
    const { window } = fresh();
    assert.ok(window.StudioToasts);
    assert.strictEqual(typeof window.StudioToasts.show, "function");
    assert.strictEqual(typeof window.StudioToasts.error, "function");
    assert.strictEqual(typeof window.StudioToasts.success, "function");
    assert.strictEqual(typeof window.StudioToasts.warn, "function");
    assert.strictEqual(typeof window.StudioToasts.info, "function");
    assert.strictEqual(typeof window.StudioToasts.clear, "function");
  });
});

describe("toasts.js — show", () => {
  it("creates container on first call", () => {
    const { window, document } = fresh();
    window.StudioToasts.show("hi");
    assert.ok(document.querySelector(".toast-container"));
  });

  it("uses textContent for the message (no HTML injection)", () => {
    const { window, document } = fresh();
    window.StudioToasts.show("<script>alert(1)</script>", "error");
    const msg = document.querySelector(".toast-message");
    assert.ok(msg);
    assert.strictEqual(msg.innerHTML.includes("<script>"), false);
    assert.match(msg.textContent, /<script>/);
  });

  it("applies kind class", () => {
    const { window, document } = fresh();
    window.StudioToasts.error("bad");
    assert.ok(document.querySelector(".toast.toast-error"));
  });

  it("adds close button", () => {
    const { window, document } = fresh();
    window.StudioToasts.show("hi");
    assert.ok(document.querySelector(".toast-close"));
  });

  it("close button removes toast", async () => {
    const { window, document } = fresh();
    window.StudioToasts.show("hi");
    document.querySelector(".toast-close").click();
    await new Promise((r) => setTimeout(r, 300));
    assert.strictEqual(document.querySelector(".toast"), null);
  });

  it("kind shortcuts set the right class", () => {
    const { window, document } = fresh();
    window.StudioToasts.error("e");
    window.StudioToasts.warn("w");
    window.StudioToasts.info("i");
    window.StudioToasts.success("s");
    assert.ok(document.querySelector(".toast-error"));
    assert.ok(document.querySelector(".toast-warn"));
    assert.ok(document.querySelector(".toast-info"));
    assert.ok(document.querySelector(".toast-success"));
  });

  it("clear removes all children", () => {
    const { window, document } = fresh();
    window.StudioToasts.show("a");
    window.StudioToasts.show("b");
    window.StudioToasts.clear();
    assert.strictEqual(document.querySelectorAll(".toast").length, 0);
  });

  it("caps visible toasts at 5", () => {
    const { window, document } = fresh();
    for (let i = 0; i < 8; i++) window.StudioToasts.show("t" + i);
    assert.strictEqual(document.querySelectorAll(".toast").length, 5);
  });
});
