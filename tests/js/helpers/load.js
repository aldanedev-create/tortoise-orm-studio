"use strict";

const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const STATIC = path.resolve(__dirname, "../../../src/tortoise_orm_studio/static");

/** Default fetch stub — returns an empty page. Override per test via options.fetch. */
function defaultFetch() {
  return Promise.resolve({
    ok: true,
    status: 200,
    json: () => Promise.resolve({ items: [], total: 0, page: 1, limit: 20 }),
  });
}

/**
 * Load a static JS file into a fresh vm context with no DOM.
 * @param {string} filename
 */
function loadNoDOM(filename) {
  const source = fs.readFileSync(path.join(STATIC, filename), "utf8");
  const sandboxWindow = {};
  const ctx = { window: sandboxWindow, console };
  vm.createContext(ctx);
  vm.runInContext(source, ctx, { filename });
  return { window: sandboxWindow, context: ctx };
}

/**
 * Load a static JS file into a vm context with a jsdom window/document.
 * @param {string} filename
 * @param {string} [html]
 * @param {{ fetch?: () => Promise<any> }} [options]
 */
function loadWithDOM(filename, html, options) {
  const { JSDOM } = require("jsdom");
  const dom = new JSDOM(html || "<!doctype html><html><body></body></html>", { url: "http://localhost/studio/" });
  const source = fs.readFileSync(path.join(STATIC, filename), "utf8");
  const ctx = {
    window: dom.window,
    document: dom.window.document,
    console,
    fetch: (options && options.fetch) || defaultFetch,
    location: { pathname: "/studio/" },
    setTimeout,
    clearTimeout,
    URLSearchParams,
  };
  vm.createContext(ctx);
  vm.runInContext(source, ctx, { filename });
  return { window: dom.window, document: dom.window.document, dom, context: ctx };
}

module.exports = { loadNoDOM, loadWithDOM, STATIC };
