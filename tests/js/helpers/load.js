"use strict";

const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const STATIC = path.resolve(__dirname, "../../../src/tortoise_orm_studio/static");

/**
 * Load a static JS file into a fresh vm context with no DOM.
 * Use for pure-JS modules like filters.js.
 *
 * @param {string} filename  basename under static/, e.g. "filters.js"
 * @returns {{ window: any, context: any }} the sandbox window and full context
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
 * Use for modules that touch the DOM, like widgets.js.
 *
 * @param {string} filename
 * @param {string} [html]  initial body HTML
 * @returns {{ window: any, document: any, dom: any, context: any }}
 */
function loadWithDOM(filename, html) {
  const { JSDOM } = require("jsdom");
  const dom = new JSDOM(html || "<!doctype html><html><body></body></html>");
  const source = fs.readFileSync(path.join(STATIC, filename), "utf8");
  const ctx = {
    window: dom.window,
    document: dom.window.document,
    console,
  };
  vm.createContext(ctx);
  vm.runInContext(source, ctx, { filename });
  return { window: dom.window, document: dom.window.document, dom, context: ctx };
}

module.exports = { loadNoDOM, loadWithDOM, STATIC };
