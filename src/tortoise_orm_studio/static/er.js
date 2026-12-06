// @ts-check
/**
 * CSP-safe, in-app ER diagram renderer.
 *
 * No Mermaid, no CDN, no `<style>` injection, no inline `style=` attributes:
 * the SVG is built with createElementNS and every colour comes from a CSS
 * class in app.css that reads a theme token. Geometry comes from the pure
 * `er-layout.js` module. The Mermaid *text* view is retained for copy/download.
 *
 * window.StudioEr.render(schema, options) -> HTMLElement
 * Types: ErAPI, Schema, ModelDesc from _types.d.ts.
 */
(function (/** @type {Window & { StudioEr?: ErAPI, StudioErLayout?: any, StudioToasts?: any }} */ global) {
  "use strict";

  var NS = "http://www.w3.org/2000/svg";

  /**
   * @param {string} tag
   * @param {Record<string, any>} attrs
   * @param {Array<Node|string>} [children]
   * @returns {SVGElement}
   */
  function svgEl(tag, attrs, children) {
    /** @type {SVGElement} */ var el = /** @type {any} */ (document.createElementNS(NS, tag));
    for (var k of Object.keys(attrs || {})) {
      var v = attrs[k];
      if (v === undefined || v === null) continue;
      el.setAttribute(k, String(v));       // attributes, never `style=`
    }
    for (var c of children || []) {
      el.appendChild(typeof c === "string" ? document.createTextNode(c) : c);
    }
    return el;
  }

  /**
   * @template {keyof HTMLElementTagNameMap} K
   * @param {K} tag
   * @param {Record<string, any>} props
   * @param {Array<Node|string>} [children]
   * @returns {HTMLElementTagNameMap[K]}
   */
  function create(tag, props, children) {
    /** @type {any} */ var el = document.createElement(tag);
    for (var k of Object.keys(props || {})) {
      var v = props[k];
      if (v === undefined) continue;
      if (k === "class") el.className = v;
      else if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2), v);
      else if (k in el) el[k] = v;
      else el.setAttribute(k, String(v));
    }
    for (var c of children || []) {
      el.appendChild(typeof c === "string" ? document.createTextNode(c) : c);
    }
    return el;
  }

  /** @param {string} msg @param {"success"|"error"} kind */
  function toast(msg, kind) {
    var T = global.StudioToasts;
    if (T) T.show(msg, kind);
  }

  /** @param {string} text */
  function copyText(text) {
    if (!navigator.clipboard) return Promise.reject(new Error("clipboard unavailable"));
    return navigator.clipboard.writeText(text);
  }

  /** @param {string} filename @param {Blob} blob */
  function download(filename, blob) {
    var reader = new FileReader();
    reader.onload = function () {
      var a = create("a", { href: String(reader.result), download: filename });
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    };
    reader.readAsDataURL(blob);
  }

  /** @returns {any} */
  function geometry() {
    var L = global.StudioErLayout;
    if (!L) throw new Error("er-layout.js must load before er.js");
    return L;
  }

  /**
   * @param {any} box
   * @param {(key: string) => void} onOpen
   * @returns {SVGElement}
   */
  function renderBox(box, onOpen) {
    var L = geometry();
    // The accessible name includes every visible label in the box (title,
    // field icons, names and kinds) so axe's label/content check is satisfied.
    var labelParts = [box.app + "." + box.name];
    box.fields.forEach(function (/** @type {Field} */ f) {
      labelParts.push((f.pk ? "\u25a0" : "\u00b7") + f.name + f.kind);
    });
    var g = svgEl("g", {
      class: "er-box", "data-model": box.key, role: "button", tabindex: "0",
      "aria-label": "Open " + labelParts.join(""),
    });
    g.appendChild(svgEl("rect", { class: "er-box-bg", x: box.x, y: box.y,
      width: box.width, height: box.height, rx: 6 }));
    g.appendChild(svgEl("rect", { class: "er-box-header", x: box.x, y: box.y,
      width: box.width, height: L.HEADER_H, rx: 6 }));
    g.appendChild(svgEl("text", { class: "er-box-title", x: box.x + 10, y: box.y + 20 },
      [box.app + "." + box.name]));

    box.fields.forEach(function (/** @type {Field} */ f, /** @type {number} */ i) {
      var y = box.y + L.HEADER_H + 13 + i * L.FIELD_H;
      var row = svgEl("g", { class: f.pk ? "er-field er-field-pk" : "er-field",
        "aria-hidden": "true" });
      row.appendChild(svgEl("text", { class: "er-field-icon", x: box.x + 10, y: y },
        [f.pk ? "\u25a0" : "\u00b7"]));
      row.appendChild(svgEl("text", { class: "er-field-name", x: box.x + 26, y: y }, [f.name]));
      row.appendChild(svgEl("text", { class: "er-field-kind", x: box.x + box.width - 10, y: y,
        "text-anchor": "end" }, [f.kind]));
      g.appendChild(row);
    });

    /** @param {Event} ev */
    function open(ev) {
      ev.preventDefault();
      onOpen(box.key);
    }
    g.addEventListener("click", open);
    g.addEventListener("keydown", function (/** @type {any} */ ev) {
      if (ev.key === "Enter" || ev.key === " ") open(ev);
    });
    return g;
  }

  /** @param {any[]} edges @param {any[]} boxes @returns {SVGElement} */
  function renderEdges(edges, boxes) {
    var L = geometry();
    var layer = svgEl("g", { class: "er-edge-layer", "aria-hidden": "true" });
    edges.forEach(function (/** @type {any} */ edge) {
      var paths = L.edgePaths(edge, boxes);
      var group = svgEl("g", { class: "er-edge er-edge-" + edge.type });
      paths.paths.forEach(function (/** @type {string} */ d) {
        group.appendChild(svgEl("path", { d: d }));
      });
      group.appendChild(svgEl("title", {}, [edge.from + " -> " + edge.to + " (" + edge.name + ")"]));
      layer.appendChild(group);
    });
    return layer;
  }

  /**
   * Serialise the live SVG to standalone SVG text. The exported file needs
   * its own colours, so token values are copied into a `<style>` block in the
   * exported copy only — the page itself never injects one.
   * @param {SVGElement} svg
   * @returns {string}
   */
  function serialise(svg) {
    var clone = /** @type {SVGElement} */ (svg.cloneNode(true));
    var names = ["er-bg", "er-box-bg", "er-box-header", "er-box-title", "er-field",
      "er-field-pk", "er-field-name", "er-field-kind", "er-field-icon",
      "er-edge", "er-edge-fk", "er-edge-o2o", "er-edge-m2m"];
    var computed = window.getComputedStyle ? window.getComputedStyle(document.documentElement) : null;
    var css = "";
    if (computed) {
      names.forEach(function (/** @type {string} */ name) {
        var value = computed.getPropertyValue("--" + name);
        if (value) css += "." + name + "{color:" + value + ";fill:" + value + ";stroke:" + value + "}\n";
      });
    }
    if (css) clone.insertBefore(svgEl("style", {}, [css]), clone.firstChild);
    return new XMLSerializer().serializeToString(clone);
  }

  /** @param {SVGElement} svg */
  function exportSvg(svg) {
    download("schema.svg", new Blob([serialise(svg)], { type: "image/svg+xml;charset=utf-8" }));
    toast("Downloaded schema.svg", "success");
  }

  /** @param {SVGElement} svg */
  function exportPng(svg) {
    var text = serialise(svg);
    // jsconfig has no DOM lib detail for SVGSVGElement.viewBox; parse the
    // attribute we set ourselves (the only source of the export size).
    var vb = (svg.getAttribute("viewBox") || "0 0 400 300").split(/[\s,]+/).map(Number);
    var width = Math.max(1, Math.round(vb[2] || 400));
    var height = Math.max(1, Math.round(vb[3] || 300));
    var url = "data:image/svg+xml;base64," + btoa(unescape(encodeURIComponent(text)));
    var img = new Image();
    img.onload = function () {
      var canvas = create("canvas", { width: width, height: height });
      var ctx = canvas.getContext("2d");
      if (!ctx) { toast("Canvas unavailable", "error"); return; }
      ctx.drawImage(img, 0, 0, width, height);
      canvas.toBlob(function (/** @type {Blob|null} */ blob) {
        if (!blob) { toast("PNG export failed", "error"); return; }
        download("schema.png", blob);
        toast("Downloaded schema.png", "success");
      }, "image/png");
    };
    img.onerror = function () { toast("PNG export failed", "error"); };
    img.src = url;
  }

  /**
   * @param {Schema | null} schema
   * @param {{ onOpen?: (key: string) => void, mermaid?: string | null }} [options]
   * @returns {HTMLElement}
   */
  function render(schema, options) {
    var opts = options || {};
    var root = create("div", { class: "er-panel" });
    var models = schema && schema.models ? schema.models : [];
    if (!models.length) {
      root.appendChild(create("p", { class: "mut" }, ["No schema available."]));
      return root;
    }

    var L = geometry();
    var mermaid = opts.mermaid || "";
    var actions = create("div", { class: "er-actions" });
    /** @param {string} label @param {() => void} fn */
    function button(label, fn) {
      var b = create("button", { type: "button" }, [label]);
      b.addEventListener("click", fn);
      actions.appendChild(b);
    }

    var boxes = L.layout(models);
    var edges = L.edges(models);
    var vb = L.viewBox(boxes);
    var svg = svgEl("svg", {
      class: "er-svg", viewBox: vb.x + " " + vb.y + " " + vb.width + " " + vb.height,
      role: "group", "aria-label": "Entity relationship diagram",
    });
    var viewport = svgEl("g", { class: "er-viewport", transform: "translate(0 0) scale(1)" });
    viewport.appendChild(renderEdges(edges, boxes));
    boxes.forEach(function (/** @type {any} */ box) {
      viewport.appendChild(renderBox(box, opts.onOpen || function () {}));
    });
    svg.appendChild(viewport);
    root.appendChild(actions);

    // --- pan / zoom entirely through the SVG `transform` attribute --------
    var tx = 0, ty = 0, scale = 1;
    /** @type {{ x: number, y: number } | null} */
    var drag = null;
    /** @param {number} x @param {number} y */
    function apply(x, y) {
      viewport.setAttribute("transform", "translate(" + x + " " + y + ") scale(" + scale + ")");
      tx = x; ty = y;
    }
    svg.addEventListener("pointerdown", function (/** @type {any} */ ev) {
      drag = { x: ev.clientX - tx, y: ev.clientY - ty };
    });
    svg.addEventListener("pointermove", function (/** @type {any} */ ev) {
      if (drag) apply(ev.clientX - drag.x, ev.clientY - drag.y);
    });
    window.addEventListener("pointerup", function () { drag = null; });
    svg.addEventListener("wheel", function (/** @type {any} */ ev) {
      ev.preventDefault();
      scale = Math.max(0.3, Math.min(3, scale * (ev.deltaY < 0 ? 1.1 : 1 / 1.1)));
      apply(tx, ty);
    });
    button("Zoom in", function () { scale = Math.min(3, scale * 1.2); apply(tx, ty); });
    button("Zoom out", function () { scale = Math.max(0.3, scale / 1.2); apply(tx, ty); });
    button("Reset", function () { scale = 1; apply(0, 0); });

    root.appendChild(svg);
    button("Export SVG", function () { exportSvg(svg); });
    button("Export PNG", function () { exportPng(svg); });

    if (mermaid) {
      button("Copy Mermaid", function () {
        copyText(mermaid).then(function () { toast("Copied", "success"); },
                               function () { toast("Copy failed", "error"); });
      });
      button("Download .mmd", function () {
        download("schema.mmd", new Blob([mermaid], { type: "text/plain;charset=utf-8" }));
        toast("Downloaded schema.mmd", "success");
      });
      root.appendChild(create("details", { class: "er-mermaid-details" }, [
        create("summary", {}, ["Mermaid source"]),
        create("pre", { class: "er-text" }, [mermaid]),
      ]));
    }
    return root;
  }

  global.StudioEr = { render: render, serialise: serialise };
})(window);
