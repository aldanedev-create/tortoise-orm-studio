"use strict";

/** v0.9.0 i18n runtime: registration, interpolation, DOM apply, persistence. */
const { describe, it } = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const { loadWithDOM, STATIC } = require("./helpers/load");

function env() {
  return loadWithDOM("i18n.js", "<!doctype html><html lang='en'><body>" +
    "<h1 data-i18n='nav.list'>List</h1>" +
    "<input data-i18n-placeholder='list.searchPlaceholder' placeholder='search'>" +
    "<button data-i18n-aria-label='detail.close' aria-label='Close'></button>" +
    "<a data-i18n-title='nav.audit' title='Audit'></a>" +
    "</body></html>");
}

describe("i18n.js — registry", () => {
  it("registers locales and exposes them sorted", () => {
    const { window: w } = env();
    const I = w.StudioI18n;
    I.register("en", { hello: "Hello" });
    I.register("zh-CN", { hello: "你好" });
    assert.deepStrictEqual(JSON.parse(JSON.stringify(I.available())), ["en", "zh-CN"]);
  });

  it("setLocale changes <html lang> and rejects unknown locales", () => {
    const { window: w, document: d } = env();
    const I = w.StudioI18n;
    I.register("en", {});
    I.register("zh-CN", {});
    assert.strictEqual(I.setLocale("ZH_cn"), true);
    assert.strictEqual(I.locale(), "zh-CN");
    assert.strictEqual(d.documentElement.getAttribute("lang"), "zh-CN");
    assert.strictEqual(I.setLocale("fr"), false);
    assert.strictEqual(I.locale(), "zh-CN");
  });

  it("t() interpolates named variables and falls back to English", () => {
    const { window: w } = env();
    const I = w.StudioI18n;
    I.register("en", { greeting: "Hi {name}", onlyEn: "English" });
    I.register("zh-CN", { greeting: "你好 {name}" });
    I.setLocale("zh-CN");
    assert.strictEqual(I.t("greeting", { name: "Ann" }), "你好 Ann");
    assert.strictEqual(I.t("onlyEn"), "English");
    assert.strictEqual(I.t("missing.key"), "missing.key");
    assert.strictEqual(I.t("greeting"), "你好 {name}");
  });

  it("apply() translates all four data-i18n attributes with textContent", () => {
    const { window: w, document: d } = env();
    const I = w.StudioI18n;
    I.register("en", {
      "nav.list": "List", "list.searchPlaceholder": "search (Enter)",
      "detail.close": "Close detail drawer", "nav.audit": "Audit",
    });
    I.register("zh-CN", {
      "nav.list": "数据列表", "list.searchPlaceholder": "搜索（回车）",
      "detail.close": "关闭详情抽屉", "nav.audit": "审计日志",
    });
    I.setLocale("zh-CN");
    assert.strictEqual(I.apply(d), 4);
    assert.strictEqual(d.querySelector("h1").textContent, "数据列表");
    assert.strictEqual(d.querySelector("input").getAttribute("placeholder"), "搜索（回车）");
    assert.strictEqual(d.querySelector("button").getAttribute("aria-label"), "关闭详情抽屉");
    assert.strictEqual(d.querySelector("a").getAttribute("title"), "审计日志");
  });

  it("load/save persist the choice and survive storage failures", () => {
    const { window: w } = env();
    const I = w.StudioI18n;
    I.register("en", {});
    I.register("zh-CN", {});
    const store = new Map();
    const storage = {
      getItem: (k) => store.get(k) || null,
      setItem: (k, v) => store.set(k, v),
    };
    assert.strictEqual(I.save("zh-CN", storage), true);
    assert.strictEqual(store.get(I.STORAGE_KEY), "zh-CN");
    I.setLocale("en");
    assert.strictEqual(I.load(storage), "zh-CN");
    const broken = { getItem() { throw new Error("denied"); }, setItem() { throw new Error("denied"); } };
    assert.strictEqual(I.save("en", broken), true);
    assert.strictEqual(I.load(broken), "en");
    assert.strictEqual(I.save("fr", storage), false);
  });
});

describe("i18n.js — bundled dictionaries", () => {
  function keys(name) {
    const text = fs.readFileSync(path.join(STATIC, name), "utf8");
    return new Set([...text.matchAll(/^  "([^"]+)":/gm)].map((m) => m[1]));
  }

  it("en and zh-CN declare exactly the same keys", () => {
    const en = keys("i18n.en.js");
    const zh = keys("i18n.zh-CN.js");
    assert.ok(en.size > 100, `expected a full dictionary, got ${en.size} keys`);
    assert.deepStrictEqual([...en].sort(), [...zh].sort());
  });

  it("every key used by the HTML shell exists in both dictionaries", () => {
    const html = fs.readFileSync(path.join(STATIC, "index.html"), "utf8");
    const used = new Set();
    for (const m of html.matchAll(/data-i18n(?:-placeholder|-aria-label|-title)?="([^"]+)"/g)) used.add(m[1]);
    for (const m of html.matchAll(/\btr\('([^']+)'/g)) used.add(m[1]);
    const en = keys("i18n.en.js");
    const zh = keys("i18n.zh-CN.js");
    for (const key of used) {
      assert.ok(en.has(key), `en.js is missing ${key}`);
      assert.ok(zh.has(key), `zh-CN.js is missing ${key}`);
    }
  });

  it("locale files are CSP-clean (no eval, no innerHTML)", () => {
    for (const name of ["i18n.js", "i18n.en.js", "i18n.zh-CN.js"]) {
      const text = fs.readFileSync(path.join(STATIC, name), "utf8");
      assert.ok(!/\beval\s*\(/.test(text), name);
      assert.ok(!/\.innerHTML\s*=/.test(text), name);
    }
  });
});
