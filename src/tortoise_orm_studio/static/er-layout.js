// @ts-check
/**
 * Pure layout for the in-app ER diagram. No DOM, no SVG, no network — just
 * deterministic geometry that can be tested with `node --test`.
 *
 * Input is `ModelDesc[]` from GET /api/schema. Output is boxes (with exact
 * coordinates) and edges (with a rendered SVG path). The DOM renderer in
 * er.js only turns these numbers into elements.
 *
 * Types: ModelDesc, Field, Relation from _types.d.ts.
 */
(function (/** @type {any} */ global) {
  "use strict";

  /** Geometry constants. Kept here so layout tests can assert exact numbers. */
  var BOX_W = 220;
  var HEADER_H = 30;
  var FIELD_H = 18;
  var FOOTER_H = 8;
  var GAP_X = 72;
  var GAP_Y = 64;
  var COLUMNS = 3;

  /**
   * Height of a model box: one header + one row per field + a little padding.
   * @param {ModelDesc} model
   * @returns {number}
   */
  function boxHeight(model) {
    return HEADER_H + model.fields.length * FIELD_H + FOOTER_H;
  }

  /**
   * Lay models out on a deterministic grid, in key order. Boxes never
   * overlap: each row is as tall as its tallest box, and rows are separated
   * by GAP_Y. Same input -> same output, so snapshots are stable.
   * @param {ModelDesc[]} models
   * @returns {Array<{ key: string, name: string, app: string, x: number, y: number,
   *                   width: number, height: number, fields: Field[] }>}
   */
  function layout(models) {
    var sorted = models.slice().sort(function (a, b) {
      return a.key < b.key ? -1 : a.key > b.key ? 1 : 0;
    });
    var boxes = [];
    var rowTop = 0;

    for (var start = 0; start < sorted.length; start += COLUMNS) {
      var row = sorted.slice(start, start + COLUMNS);
      var tallest = 0;
      for (var c = 0; c < row.length; c++) {
        var m = row[c];
        var h = boxHeight(m);
        if (h > tallest) tallest = h;
        boxes.push({
          key: m.key,
          name: m.name,
          app: m.app,
          x: c * (BOX_W + GAP_X),
          y: rowTop,
          width: BOX_W,
          height: h,
          fields: m.fields,
        });
      }
      rowTop += tallest + GAP_Y;
    }
    return boxes;
  }

  /**
   * Where a relationship line meets a box. We attach to the facing sides
   * (right of the left box, left of the right box) unless one box is clearly
   * above the other, in which case we use top/bottom.
   * @param {{x:number,y:number,width:number,height:number}} a
   * @param {{x:number,y:number,width:number,height:number}} b
   * @returns {{ from: [number,number], to: [number,number] }}
   */
  function anchors(a, b) {
    var ac = [a.x + a.width / 2, a.y + a.height / 2];
    var bc = [b.x + b.width / 2, b.y + b.height / 2];
    var dx = bc[0] - ac[0];
    var dy = bc[1] - ac[1];
    if (Math.abs(dx) >= Math.abs(dy)) {
      return dx >= 0
        ? { from: [a.x + a.width, ac[1]], to: [b.x, bc[1]] }
        : { from: [a.x, ac[1]], to: [b.x + b.width, bc[1]] };
    }
    return dy >= 0
      ? { from: [ac[0], a.y + a.height], to: [bc[0], b.y] }
      : { from: [ac[0], a.y], to: [bc[0], b.y + b.height] };
  }

  /**
   * Crow's-foot decoration at one end of a line. `one` draws a single bar,
   * `many` draws the three-pronged foot. Points are absolute coordinates.
   * @param {"one"|"many"} cardinality
   * @param {[number,number]} at
   * @param {[number,number]} towards
   * @returns {Array<Array<[number,number]>>} polylines, each an array of [x,y] points
   */
  function foot(cardinality, at, towards) {
    if (cardinality === "one") {
      var ux = towards[0] - at[0];
      var uy = towards[1] - at[1];
      var len = Math.sqrt(ux * ux + uy * uy) || 1;
      var nx = -uy / len * 6;
      var ny = ux / len * 6;
      return [[[at[0] + nx, at[1] + ny], [at[0] - nx, at[1] - ny]]];
    }
    // Three prongs: centre and two diagonals, all extending `12`px inward.
    var vx = towards[0] - at[0];
    var vy = towards[1] - at[1];
    var m = Math.sqrt(vx * vx + vy * vy) || 1;
    var fx = vx / m;
    var fy = vy / m;
    var px = -fy;
    var py = fx;
    return [
      [[at[0] + fx * 12, at[1] + fy * 12], at],
      [[at[0] + fx * 12 + px * 6, at[1] + fy * 12 + py * 6], at],
      [[at[0] + fx * 12 - px * 6, at[1] + fy * 12 - py * 6], at],
    ];
  }

  /**
   * Derive edges from the models' relations. M2M is deduplicated by pair so
   * the same relation is not drawn twice (once from each end).
   * @param {ModelDesc[]} models
   * @returns {Array<{ from: string, to: string, type: string, name: string }>}
   */
  function edges(models) {
    /** @type {Array<{ from: string, to: string, type: string, name: string }>} */
    var out = [];
    var seen = Object.create(null);
    var byKey = Object.create(null);
    models.forEach(function (m) { byKey[m.key] = m; });

    models.forEach(function (m) {
      (m.relations || []).forEach(function (r) {
        if (!byKey[r.model]) return;                 // model not in schema
        var from, to;
        if (r.type === "m2m") {
          var pair = [m.key, r.model].sort().join("\u0000");
          if (seen[pair]) return;
          seen[pair] = true;
          from = m.key; to = r.model;
        } else if (r.type === "fk" || r.type === "o2o") {
          // Mermaid draws the related model on the "one" side.
          from = r.model; to = m.key;
        } else {
          from = r.model; to = m.key;                // backward_fk / backward_o2o
        }
        out.push({ from: from, to: to, type: r.type, name: r.name });
      });
    });
    return out;
  }

  /**
   * Cardinality of each end of a relationship, in Mermaid's notation.
   * @param {string} type
   * @returns {{ from: "one"|"many", to: "one"|"many" }}
   */
  function cardinality(type) {
    if (type === "m2m") return { from: "many", to: "many" };
    if (type === "o2o" || type === "backward_o2o") return { from: "one", to: "one" };
    return { from: "one", to: "many" };
  }

  /**
   * Build the SVG path data for one relationship: one connector plus the
   * crow's-foot bars at both ends. Returned as plain strings of `d` data so
   * the DOM layer never has to do geometry.
   * @param {{from:string,to:string,type:string,name:string}} edge
   * @param {Array<{key:string,x:number,y:number,width:number,height:number}>} boxes
   * @returns {{ paths: string[], mid: [number,number], type: string }}
   */
  function edgePaths(edge, boxes) {
    var a = boxes.find(function (b) { return b.key === edge.from; });
    var b = boxes.find(function (x) { return x.key === edge.to; });
    if (!a || !b) return { paths: [], mid: [0, 0], type: edge.type };

    var pts = anchors(a, b);
    var p = pts.from;
    var q = pts.to;
    var paths = ["M" + p[0] + "," + p[1] + " L" + q[0] + "," + q[1]];
    var card = cardinality(edge.type);
    foot(card.from, p, q).forEach(function (line) {
      paths.push("M" + line[0][0] + "," + line[0][1] + " L" + line[1][0] + "," + line[1][1]);
    });
    foot(card.to, q, p).forEach(function (line) {
      paths.push("M" + line[0][0] + "," + line[0][1] + " L" + line[1][0] + "," + line[1][1]);
    });
    return {
      paths: paths,
      mid: [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2],
      type: edge.type,
    };
  }

  /**
   * Overall SVG viewBox for a set of boxes, with a small margin.
   * @param {Array<{x:number,y:number,width:number,height:number}>} boxes
   * @returns {{ x: number, y: number, width: number, height: number }}
   */
  function viewBox(boxes) {
    if (!boxes.length) return { x: 0, y: 0, width: 400, height: 300 };
    var minX = Math.min.apply(null, boxes.map(function (b) { return b.x; }));
    var minY = Math.min.apply(null, boxes.map(function (b) { return b.y; }));
    var maxX = Math.max.apply(null, boxes.map(function (b) { return b.x + b.width; }));
    var maxY = Math.max.apply(null, boxes.map(function (b) { return b.y + b.height; }));
    var pad = 24;
    return {
      x: minX - pad, y: minY - pad,
      width: Math.max(1, maxX - minX + 2 * pad),
      height: Math.max(1, maxY - minY + 2 * pad),
    };
  }

  global.StudioErLayout = {
    BOX_W: BOX_W, HEADER_H: HEADER_H, FIELD_H: FIELD_H, FOOTER_H: FOOTER_H, GAP_X: GAP_X,
    GAP_Y: GAP_Y, COLUMNS: COLUMNS,
    boxHeight: boxHeight, layout: layout, anchors: anchors, foot: foot,
    edges: edges, cardinality: cardinality, edgePaths: edgePaths, viewBox: viewBox,
  };
})(typeof window !== "undefined" ? window : globalThis);
