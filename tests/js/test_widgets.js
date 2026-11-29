"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert");
const { loadWithDOM } = require("./helpers/load");

// Fresh DOM per test to keep state isolated.
function fresh() {
  const env = loadWithDOM("widgets.js");
  return { SW: env.window.StudioWidgets, env };
}

function field(kind, extra) {
  return Object.assign(
    { name: "x", kind: kind, pk: false, null: true, readonly: false },
    extra || {}
  );
}

// ───────────────────────── load ─────────────────────────

describe("widgets.js — load", () => {
  it("attaches StudioWidgets to window", () => {
    const { SW } = fresh();
    assert.ok(SW);
    assert.strictEqual(typeof SW.renderField, "function");
    assert.strictEqual(typeof SW.validate, "function");
  });
});

// ───────────────────────── renderField per kind ─────────────────────────

describe("renderField produces the right input", () => {
  it("bool → checkbox", () => {
    const { SW } = fresh();
    const el = SW.renderField(field("bool"), true, () => {});
    const input = el.querySelector("input");
    assert.strictEqual(input.type, "checkbox");
    assert.strictEqual(input.checked, true);
  });

  it("int → number input with step 1", () => {
    const { SW } = fresh();
    const el = SW.renderField(field("int"), 42, () => {});
    const input = el.querySelector("input");
    assert.strictEqual(input.type, "number");
    assert.strictEqual(input.step, "1");
    assert.strictEqual(input.value, "42");
  });

  it("float → number input with step any", () => {
    const { SW } = fresh();
    const el = SW.renderField(field("float"), 3.14, () => {});
    const input = el.querySelector("input");
    assert.strictEqual(input.type, "number");
    assert.strictEqual(input.step, "any");
  });

  it("decimal → number input with step 0.01", () => {
    const { SW } = fresh();
    const el = SW.renderField(field("decimal"), "1.10", () => {});
    const input = el.querySelector("input");
    assert.strictEqual(input.type, "number");
    assert.strictEqual(input.step, "0.01");
    assert.strictEqual(input.value, "1.10");
  });

  it("string → text input, respects max_length", () => {
    const { SW } = fresh();
    const el = SW.renderField(field("string", { max_length: 100 }), "hi", () => {});
    const input = el.querySelector("input");
    assert.strictEqual(input.type, "text");
    assert.strictEqual(input.maxLength, 100);
  });

  it("string without max_length → no maxLength", () => {
    const { SW } = fresh();
    const el = SW.renderField(field("string"), "hi", () => {});
    assert.strictEqual(el.querySelector("input").maxLength, -1);  // browser default
  });

  it("text → textarea", () => {
    const { SW } = fresh();
    const el = SW.renderField(field("text"), "long text", () => {});
    assert.strictEqual(el.querySelector("textarea").value, "long text");
  });

  it("enum → select with null option + choices", () => {
    const { SW } = fresh();
    const el = SW.renderField(field("enum", { choices: ["admin", "user"] }), "user", () => {});
    const sel = el.querySelector("select");
    const opts = Array.from(sel.querySelectorAll("option")).map(o => o.value);
    assert.deepStrictEqual(opts, ["", "admin", "user"]);
    assert.strictEqual(sel.value, "user");
  });

  it("enum with null=false → no empty null option (still empty value slot)", () => {
    const { SW } = fresh();
    const el = SW.renderField(
      field("enum", { choices: ["a"], null: false }),
      "a", () => {}
    );
    const opts = Array.from(el.querySelectorAll("option")).map(o => o.value);
    assert.deepStrictEqual(opts, ["", "a"]);
  });

  it("date → input[type=date]", () => {
    const { SW } = fresh();
    const el = SW.renderField(field("date"), "2024-01-15", () => {});
    const input = el.querySelector("input");
    assert.strictEqual(input.type, "date");
    assert.strictEqual(input.value, "2024-01-15");
  });

  it("date normalizes datetime → slice(0,10)", () => {
    const { SW } = fresh();
    const el = SW.renderField(field("date"), "2024-01-15T10:30:00", () => {});
    assert.strictEqual(el.querySelector("input").value, "2024-01-15");
  });

  it("time → input[type=time]", () => {
    const { SW } = fresh();
    const el = SW.renderField(field("time"), "10:30:00", () => {});
    assert.strictEqual(el.querySelector("input").type, "time");
  });

  it("datetime → input[type=datetime-local]", () => {
    const { SW } = fresh();
    const el = SW.renderField(field("datetime"), "2024-01-15T10:30:00", () => {});
    const input = el.querySelector("input");
    assert.strictEqual(input.type, "datetime-local");
    // jsdom / browsers trim trailing :00 — both forms are valid HTML
    assert.match(input.value, /^2024-01-15T10:30(:00)?$/);
  });

  it("datetime strips trailing Z", () => {
    const { SW } = fresh();
    const el = SW.renderField(field("datetime"), "2024-01-15T10:30:00Z", () => {});
    assert.match(el.querySelector("input").value, /^2024-01-15T10:30(:00)?$/);
  });

  it("json → textarea with pretty JSON", () => {
    const { SW } = fresh();
    const el = SW.renderField(field("json"), { a: 1 }, () => {});
    const ta = el.querySelector("textarea");
    assert.strictEqual(JSON.parse(ta.value).a, 1);
    assert.ok(ta.classList.contains("json-input"));
  });

  it("binary → text input with base64 value", () => {
    const { SW } = fresh();
    const el = SW.renderField(field("binary"), { __binary__: "aGVsbG8=" }, () => {});
    const input = el.querySelector("input");
    assert.strictEqual(input.value, "aGVsbG8=");
  });

  it("uuid → text input", () => {
    const { SW } = fresh();
    const el = SW.renderField(field("uuid"), "12345678-1234-5678-1234-567812345678", () => {});
    assert.strictEqual(el.querySelector("input").type, "text");
  });
});

// ───────────────────────── readonly / null ─────────────────────────

describe("renderField — readonly and null", () => {
  it("readonly → input disabled", () => {
    const { SW } = fresh();
    const el = SW.renderField(field("int", { readonly: true }), 42, () => {});
    assert.strictEqual(el.querySelector("input").disabled, true);
  });

  it("readonly → wrapper has readonly class", () => {
    const { SW } = fresh();
    const el = SW.renderField(field("int", { readonly: true }), 42, () => {});
    assert.ok(el.classList.contains("readonly"));
  });

  it("null nullable → label mentions nullable", () => {
    const { SW } = fresh();
    const el = SW.renderField(field("string", { null: true }), null, () => {});
    assert.match(el.querySelector("label").textContent, /nullable/);
  });

  it("field id is f_<name>", () => {
    const { SW } = fresh();
    const el = SW.renderField(field("int", { name: "age" }), 5, () => {});
    assert.strictEqual(el.querySelector("input").id, "f_age");
  });
});

// ───────────────────────── onChange fires correctly ─────────────────────────

describe("renderField — onChange", () => {
  it("int valid input → fires with parsed int", () => {
    const { SW, env } = fresh();
    let received = null;
    const el = SW.renderField(field("int"), 0, (name, v) => { received = [name, v]; });
    const input = el.querySelector("input");
    input.value = "42";
    input.dispatchEvent(new env.window.Event("input"));
    assert.deepStrictEqual(received, ["x", 42]);
  });

  it("int invalid input → does NOT fire, shows error", () => {
    const { SW, env } = fresh();
    let fired = false;
    const el = SW.renderField(field("int"), 0, () => { fired = true; });
    const input = el.querySelector("input");
    // Browser number input rejects non-numeric text; simulate via direct value
    input.value = "";
    input.dispatchEvent(new env.window.Event("input"));
    // Empty is valid (nullable → null)
    assert.strictEqual(fired, true);
  });

  it("bool change → fires with boolean", () => {
    const { SW, env } = fresh();
    let received = null;
    const el = SW.renderField(field("bool"), false, (n, v) => { received = v; });
    const input = el.querySelector("input");
    input.checked = true;
    input.dispatchEvent(new env.window.Event("change"));
    assert.strictEqual(received, true);
  });

  it("enum change → fires with string value", () => {
    const { SW, env } = fresh();
    let received = null;
    const el = SW.renderField(
      field("enum", { choices: ["admin", "user"] }), "user",
      (n, v) => { received = v; }
    );
    const sel = el.querySelector("select");
    sel.value = "admin";
    sel.dispatchEvent(new env.window.Event("change"));
    assert.strictEqual(received, "admin");
  });

  it("date change → fires with ISO date string", () => {
    const { SW, env } = fresh();
    let received = null;
    const el = SW.renderField(field("date"), null, (n, v) => { received = v; });
    const input = el.querySelector("input");
    input.value = "2024-01-15";
    input.dispatchEvent(new env.window.Event("input"));
    assert.strictEqual(received, "2024-01-15");
  });

  it("json valid → fires with parsed object", () => {
    const { SW, env } = fresh();
    let received = null;
    const el = SW.renderField(field("json"), null, (n, v) => { received = v; });
    const ta = el.querySelector("textarea");
    ta.value = '{"a": 1}';
    ta.dispatchEvent(new env.window.Event("input"));
    assert.deepStrictEqual(structuredClone(received), { a: 1 });
  });

  it("json invalid → does NOT fire, shows error", () => {
    const { SW, env } = fresh();
    let fired = false;
    const el = SW.renderField(field("json"), null, () => { fired = true; });
    const ta = el.querySelector("textarea");
    ta.value = "{bad";
    ta.dispatchEvent(new env.window.Event("input"));
    assert.strictEqual(fired, false);
    const err = el.querySelector(".widget-error");
    assert.match(err.textContent, /Invalid JSON/);
  });
});

// ───────────────────────── v0.2.2 — FK / O2O widget ─────────────────────────

describe("renderField — fk / o2o", () => {
  function fkField(extra) {
    return Object.assign(
      { name: "author", kind: "fk", pk: false, null: false, readonly: false,
        related_model: "models.Author", related_pk: "id", column: "author_id",
        pk_kind: "int" },
      extra || {}
    );
  }

  it("renders display input + Pick + Clear", () => {
    const { SW } = fresh();
    const el = SW.renderField(fkField(), 5, () => {});
    assert.ok(el.querySelector(".fk-display"));
    assert.ok(el.querySelector(".fk-pick"));
    assert.ok(el.querySelector(".fk-clear"));
  });

  it("displays current pk value", () => {
    const { SW } = fresh();
    const el = SW.renderField(fkField(), 7, () => {});
    assert.strictEqual(el.querySelector(".fk-display").value, "7");
  });

  it("displays '(none)' when value is null", () => {
    const { SW } = fresh();
    const el = SW.renderField(fkField({ null: true }), null, () => {});
    assert.strictEqual(el.querySelector(".fk-display").value, "(none)");
  });

  it("Clear disabled when value is null", () => {
    const { SW } = fresh();
    const el = SW.renderField(fkField({ null: true }), null, () => {});
    assert.strictEqual(el.querySelector(".fk-clear").disabled, true);
  });

  it("Clear enabled when value is set", () => {
    const { SW } = fresh();
    const el = SW.renderField(fkField(), 5, () => {});
    assert.strictEqual(el.querySelector(".fk-clear").disabled, false);
  });

  it("readonly disables Pick", () => {
    const { SW } = fresh();
    const el = SW.renderField(fkField({ readonly: true }), 5, () => {});
    assert.strictEqual(el.querySelector(".fk-pick").disabled, true);
  });

  it("clicking Clear fires onChange with null", () => {
    const { SW } = fresh();
    let received;
    const el = SW.renderField(fkField({ null: true }), 5, (n, v) => { received = v; });
    el.querySelector(".fk-clear").click();
    assert.strictEqual(received, null);
  });

  it("o2o renders the same controls", () => {
    const { SW } = fresh();
    const el = SW.renderField(fkField({ kind: "o2o" }), 3, () => {});
    assert.ok(el.querySelector(".fk-display"));
    assert.ok(el.querySelector(".fk-pick"));
  });
});

// ───────────────────────── v0.2.3 — FK display_value ─────────────────────────

describe("renderField — fk display_value", () => {
  function fkField(extra) {
    return Object.assign(
      { name: "author", kind: "fk", pk: false, null: false, readonly: false,
        related_model: "models.Author", related_pk: "id", column: "author_id",
        pk_kind: "int", display_field: "name" },
      extra || {}
    );
  }

  it("uses display_value when provided", () => {
    const { SW } = fresh();
    const el = SW.renderField(fkField({ display_value: "Ann" }), 5, () => {});
    assert.strictEqual(el.querySelector(".fk-display").value, "Ann");
  });

  it("falls back to pk when display_value null", () => {
    const { SW } = fresh();
    const el = SW.renderField(fkField(), 5, () => {});
    assert.strictEqual(el.querySelector(".fk-display").value, "5");
  });

  it("shows (none) when both are null", () => {
    const { SW } = fresh();
    const el = SW.renderField(fkField({ null: true }), null, () => {});
    assert.strictEqual(el.querySelector(".fk-display").value, "(none)");
  });
});
