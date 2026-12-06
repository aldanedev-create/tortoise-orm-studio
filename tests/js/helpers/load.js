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
 * @param {{ fetch?: () => Promise<any>, preload?: string[] }} [options]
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
    // SVG/Blob export paths use these browser globals from jsdom.
    XMLSerializer: dom.window.XMLSerializer,
    Blob: dom.window.Blob,
    FileReader: dom.window.FileReader,
    Image: dom.window.Image,
    btoa: (s) => Buffer.from(String(s), "binary").toString("base64"),
    atob: (s) => Buffer.from(String(s), "base64").toString("binary"),
  };
  vm.createContext(ctx);
  // Optional static files loaded into the same context before `filename`, in
  // order — used by modules with a real dependency (e.g. er.js + er-layout.js).
  for (const pre of (options && options.preload) || []) {
    const preSrc = fs.readFileSync(path.join(STATIC, pre), "utf8");
    vm.runInContext(preSrc, ctx, { filename: pre });
  }
  vm.runInContext(source, ctx, { filename });
  return { window: dom.window, document: dom.window.document, dom, context: ctx };
}

module.exports = { loadNoDOM, loadWithDOM, STATIC };
