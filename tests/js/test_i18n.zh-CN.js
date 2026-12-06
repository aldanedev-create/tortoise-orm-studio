"use strict";

/** Simplified Chinese locale dictionary: same shape, no markup. */
const { describe, it } = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { STATIC } = require("./helpers/load");

describe("i18n.zh-CN.js", () => {
  it("registers under the canonical zh-CN key", () => {
    const source = fs.readFileSync(path.join(STATIC, "i18n.zh-CN.js"), "utf8");
    let captured = null;
    const ctx = { window: { StudioI18n: { register: (locale, dict) => { captured = { locale, dict }; } } } };
    vm.createContext(ctx);
    vm.runInContext(source, ctx, { filename: "i18n.zh-CN.js" });
    assert.strictEqual(captured.locale, "zh-CN");
    assert.ok(Object.keys(captured.dict).length > 100);
    for (const value of Object.values(captured.dict)) {
      assert.ok(!/<[a-z]/i.test(value), `HTML in a translation: ${value}`);
    }
  });
});
