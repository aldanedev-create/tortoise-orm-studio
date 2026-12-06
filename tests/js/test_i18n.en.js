"use strict";

/** English locale dictionary: shipped, parseable, and free of markup. */
const { describe, it } = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { STATIC } = require("./helpers/load");

describe("i18n.en.js", () => {
  it("registers a large dictionary without inline markup", () => {
    const source = fs.readFileSync(path.join(STATIC, "i18n.en.js"), "utf8");
    let captured = null;
    const ctx = { window: { StudioI18n: { register: (locale, dict) => { captured = { locale, dict }; } } } };
    vm.createContext(ctx);
    vm.runInContext(source, ctx, { filename: "i18n.en.js" });
    assert.strictEqual(captured.locale, "en");
    assert.ok(Object.keys(captured.dict).length > 100);
    for (const value of Object.values(captured.dict)) {
      assert.ok(!/<[a-z]/i.test(value), `HTML in a translation: ${value}`);
    }
  });
});
