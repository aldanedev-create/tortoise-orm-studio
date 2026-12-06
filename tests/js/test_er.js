"use strict";

/**
 * er.js — the CSP-safe SVG renderer, exercised through jsdom.
 *
 * The important properties are: SVG elements (not HTML), no inline style
 * attributes, CSS classes only, PK marking, crow's-foot edges, click-to-open,
 * pan/zoom via the transform attribute, and the retained Mermaid text path.
 */
const { describe, it } = require("node:test");
const assert = require("node:assert");
const { loadWithDOM } = require("./helpers/load");

function fresh() {
  return loadWithDOM("er.js", undefined, { preload: ["er-layout.js"] });
}

const SCHEMA = {
  read_only: false,
  connections: ["default"],
  limits: { default_page_size: 25, max_page_size: 200, max_bulk: 3 },
  models: [
    {
      key: "models.Author", app: "models", name: "Author", table: "authors", pk: "id",
      fields: [
        { name: "id", kind: "int", pk: true, null: false, readonly: true },
        { name: "name", kind: "string", pk: false, null: false, readonly: false },
      ],
      relations: [{ name: "books", type: "backward_fk", model: "models.Book" }],
      list_display: [], search_fields: [], filter_paths: {},
    },
    {
      key: "models.Book", app: "models", name: "Book", table: "books", pk: "id",
      fields: [{ name: "id", kind: "int", pk: true, null: false, readonly: true }],
      relations: [{ name: "author", type: "fk", model: "models.Author" }],
      list_display: [], search_fields: [], filter_paths: {},
    },
  ],
};

const MERMAID = "erDiagram\n  models_Author {\n    int id PK\n  }";

/** jsdom does not load app.css, so set the tokens the exporter reads. */
function setTokens(document) {
  for (const name of ["er-box-bg", "er-box-title", "er-field-name", "er-edge-fk"]) {
    document.documentElement.style.setProperty("--" + name, "#123456");
  }
}

describe("er.js — load", () => {
  it("attaches StudioEr with a render function", () => {
    const { window } = fresh();
    assert.strictEqual(typeof window.StudioEr.render, "function");
  });

  it("requires er-layout.js to be loaded first", () => {
    const env = loadWithDOM("er.js");
    assert.throws(() => env.window.StudioEr.render(SCHEMA), /er-layout\.js/);
  });
});

describe("er.js — placeholder and SVG", () => {
  it("null schema -> placeholder", () => {
    const { window } = fresh();
    assert.match(window.StudioEr.render(null).textContent, /No schema/);
  });

  it("schema with no models -> placeholder", () => {
    const { window } = fresh();
    assert.match(window.StudioEr.render({ ...SCHEMA, models: [] }).textContent, /No schema/);
  });

  it("renders an SVG element, not HTML markup", () => {
    const { window } = fresh();
    const el = window.StudioEr.render(SCHEMA);
    const svg = el.querySelector("svg.er-svg");
    assert.ok(svg);
    assert.strictEqual(svg.namespaceURI, "http://www.w3.org/2000/svg");
    assert.ok(svg.getAttribute("viewBox"));
  });

  it("renders one clickable box per model", () => {
    const { window } = fresh();
    const el = window.StudioEr.render(SCHEMA);
    const boxes = el.querySelectorAll("g.er-box");
    assert.strictEqual(boxes.length, 2);
    assert.strictEqual(boxes[0].getAttribute("data-model"), "models.Author");
    assert.strictEqual(boxes[0].getAttribute("role"), "button");
  });

  it("marks PK fields with a distinct class and icon", () => {
    const { window } = fresh();
    const el = window.StudioEr.render(SCHEMA);
    const pk = el.querySelectorAll("g.er-field-pk");
    assert.strictEqual(pk.length, 2, "one PK per model");
    assert.match(pk[0].textContent, /^\u25a0/);
  });

  it("renders crow's-foot edges for the relationships", () => {
    const { window } = fresh();
    const el = window.StudioEr.render(SCHEMA);
    const edges = el.querySelectorAll("g.er-edge");
    assert.ok(edges.length >= 1);
    assert.ok(el.querySelector("g.er-edge-fk"));
    for (const e of edges) assert.ok(e.querySelector("path[d]"));
  });
});

describe("er.js — CSP safety", () => {
  it("never sets an inline style attribute", () => {
    const { window } = fresh();
    const el = window.StudioEr.render(SCHEMA, { mermaid: MERMAID });
    assert.strictEqual(el.querySelector('[style]'), null, "no style= anywhere in generated markup");
  });

  it("never injects a <style> element into the page", () => {
    const { window } = fresh();
    const el = window.StudioEr.render(SCHEMA, { mermaid: MERMAID });
    assert.strictEqual(el.querySelector("style"), null);
  });

  it("uses classes for every colour-bearing element", () => {
    const { window } = fresh();
    const el = window.StudioEr.render(SCHEMA);
    for (const n of el.querySelectorAll(".er-box-bg, .er-box-header, .er-box-title, .er-edge path")) {
      assert.ok(n.getAttribute("class") || n.parentElement.getAttribute("class"),
        "paint elements must be classed so app.css tokens apply");
    }
  });

  it("encodes user data as SVG text, never markup", () => {
    const { window } = fresh();
    const evil = JSON.parse(JSON.stringify(SCHEMA));
    evil.models[0].name = "<img src=x onerror=alert(1)>";
    const el = window.StudioEr.render(evil);
    assert.strictEqual(el.querySelector("img"), null);
    assert.match(el.textContent, /<img src=x onerror=alert\(1\)>/);
  });
});

describe("er.js — interaction", () => {
  it("clicking a box calls onOpen with its model key", () => {
    const { window } = fresh();
    const opened = [];
    const el = window.StudioEr.render(SCHEMA, { onOpen: k => opened.push(k) });
    const box = el.querySelector('g[data-model="models.Book"]');
    box.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    assert.deepStrictEqual(opened, ["models.Book"]);
  });

  it("Enter on a focused box opens it too", () => {
    const { window } = fresh();
    const opened = [];
    const el = window.StudioEr.render(SCHEMA, { onOpen: k => opened.push(k) });
    const box = el.querySelector('g[data-model="models.Author"]');
    box.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    assert.deepStrictEqual(opened, ["models.Author"]);
  });

  it("zoom buttons change only the transform attribute", () => {
    const { window } = fresh();
    const el = window.StudioEr.render(SCHEMA);
    const vp = el.querySelector("g.er-viewport");
    const before = vp.getAttribute("transform");
    const buttons = Array.from(el.querySelectorAll(".er-actions button"));
    const zoom = buttons.find(b => /Zoom in/.test(b.textContent));
    zoom.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    assert.notStrictEqual(vp.getAttribute("transform"), before);
    assert.match(vp.getAttribute("transform"), /^translate\(.*\) scale\([\d.]+\)$/);
    assert.strictEqual(vp.hasAttribute("style"), false);
  });

  it("Reset restores the identity transform", () => {
    const { window } = fresh();
    const el = window.StudioEr.render(SCHEMA);
    const vp = el.querySelector("g.er-viewport");
    const buttons = Array.from(el.querySelectorAll(".er-actions button"));
    buttons.find(b => /Zoom in/.test(b.textContent)).dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    buttons.find(b => /Reset/.test(b.textContent)).dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    assert.strictEqual(vp.getAttribute("transform"), "translate(0 0) scale(1)");
  });

  it("wheel zoom stays within bounds", () => {
    const { window } = fresh();
    const el = window.StudioEr.render(SCHEMA);
    const vp = el.querySelector("g.er-viewport");
    for (let i = 0; i < 30; i++) {
      el.querySelector("svg").dispatchEvent(new window.WheelEvent("wheel", { deltaY: -100 }));
    }
    const scale = Number(vp.getAttribute("transform").match(/scale\(([\d.]+)\)/)[1]);
    assert.ok(scale <= 3, `scale ${scale} must be capped at 3`);
  });
});

describe("er.js — Mermaid export path retained", () => {
  it("offers Copy Mermaid and .mmd download when text is supplied", () => {
    const { window } = fresh();
    const el = window.StudioEr.render(SCHEMA, { mermaid: MERMAID });
    const labels = Array.from(el.querySelectorAll(".er-actions button"), b => b.textContent);
    assert.ok(labels.includes("Copy Mermaid"));
    assert.ok(labels.includes("Download .mmd"));
    assert.match(el.querySelector(".er-mermaid-details pre").textContent, /erDiagram/);
  });

  it("hides Mermaid controls when there is no text", () => {
    const { window } = fresh();
    const el = window.StudioEr.render(SCHEMA);
    const labels = Array.from(el.querySelectorAll(".er-actions button"), b => b.textContent);
    assert.ok(!labels.includes("Copy Mermaid"));
    assert.strictEqual(el.querySelector(".er-mermaid-details"), null);
  });

  it("offers SVG and PNG export", () => {
    const { window } = fresh();
    const el = window.StudioEr.render(SCHEMA);
    const labels = Array.from(el.querySelectorAll(".er-actions button"), b => b.textContent);
    assert.ok(labels.includes("Export SVG"));
    assert.ok(labels.includes("Export PNG"));
  });
});

describe("er.js — export", () => {
  it("serialise produces a standalone SVG with xmlns and theme colours", () => {
    const { window, document } = fresh();
    setTokens(document);
    const el = window.StudioEr.render(SCHEMA);
    const svg = el.querySelector("svg.er-svg");
    const text = window.StudioEr.serialise(svg);
    assert.match(text, /xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
    assert.match(text, /<style>/, "exported copy carries its own colours");
    assert.ok(!svg.querySelector("style"), "live DOM stays free of <style>");
  });

  it("serialise does not mutate the live SVG", () => {
    const { window } = fresh();
    const el = window.StudioEr.render(SCHEMA);
    const svg = el.querySelector("svg.er-svg");
    const before = svg.outerHTML;
    window.StudioEr.serialise(svg);
    assert.strictEqual(svg.outerHTML, before);
  });

  it("Export SVG button triggers a data: download of schema.svg", () => {
    const { window } = fresh();
    const el = window.StudioEr.render(SCHEMA);
    const clicks = [];
    window.document.body.appendChild = function (a) {
      if (a.tagName === "A") clicks.push(a.getAttribute("download"));
      return a;
    };
    window.document.body.removeChild = function () {};
    const buttons = Array.from(el.querySelectorAll(".er-actions button"));
    buttons.find(b => /Export SVG/.test(b.textContent)).dispatchEvent(
      new window.MouseEvent("click", { bubbles: true }));
    // FileReader is async in jsdom; flush the microtask queue.
    return new Promise(resolve => setTimeout(resolve, 20)).then(() => {
      assert.ok(clicks.includes("schema.svg"), `downloads: ${clicks.join(",")}`);
    });
  });
});
