// @ts-check
/**
 * Shareable view state in the URL hash (program B, v0.3.3).
 *
 * Plain `#key=value&...` pairs — no JSON, no secrets, no row data. Pure
 * encode/decode functions tested without a DOM; the DOM wiring (reading
 * location.hash and listening to hashchange) lives in app.js.
 */
(function (/** @type {any} */ global) {
  "use strict";

  /** Keys that may appear in the hash, in a stable order. */
  var KEYS = ["m", "v", "f", "s", "p", "c", "q", "cn"];

  /**
   * @param {any} state
   * @returns {string} a hash WITHOUT the leading '#'
   */
  function encode(state) {
    var pairs = [];
    for (var key of KEYS) {
      var value = state && state[key];
      if (value === undefined || value === null || value === "") continue;
      if (Array.isArray(value) && value.length === 0) continue;
      pairs.push(encodeURIComponent(key) + "=" + encodeURIComponent(String(value)));
    }
    return pairs.join("&");
  }

  /**
   * @param {string} hash with or without a leading '#'
   * @returns {Record<string, string>}
   */
  function decode(hash) {
    /** @type {Record<string, string>} */
    var out = {};
    var raw = String(hash || "").replace(/^#/, "");
    if (!raw) return out;
    for (var pair of raw.split("&")) {
      var i = pair.indexOf("=");
      if (i <= 0) continue;
      var key = decodeURIComponent(pair.slice(0, i));
      if (KEYS.indexOf(key) < 0) continue;          // unknown keys are dropped
      try {
        out[key] = decodeURIComponent(pair.slice(i + 1));
      } catch (e) {
        // Malformed percent-encoding: ignore just that pair.
      }
    }
    return out;
  }

  /**
   * Merge a decoded hash into a state object, coercing numeric fields.
   * @param {string} hash
   * @param {any} base
   * @returns {any}
   */
  function apply(hash, base) {
    var parts = decode(hash);
    /** @type {any} */
    var out = {};
    for (var k of Object.keys(base || {})) out[k] = base[k];
    if (parts.m !== undefined) out.model = parts.m;
    if (parts.v !== undefined) out.view = parts.v;
    if (parts.q !== undefined) out.search = parts.q;
    if (parts.cn !== undefined) out.connection = parts.cn;
    if (parts.c !== undefined) out.cols = parts.c.split(",").filter(Boolean);
    if (parts.s !== undefined) out.sort = parts.s;
    if (parts.f !== undefined) {
      // Filters are stored as `field:op:value` triples; values are kept as
      // strings and go through the same whitelist as manual filters.
      out.filters = parts.f.split("~").map(function (/** @type {string} */ triple) {
        var bits = triple.split(":");
        return { field: bits[0] || "", op: bits[1] || "eq", value: bits.slice(2).join(":") };
      }).filter(function (/** @type {any} */ f) { return !!f.field; });
    }
    if (parts.p !== undefined) {
      var n = Number(parts.p);
      out.page = Number.isFinite(n) && n > 0 ? Math.floor(n) : 1;
    }
    return out;
  }

  /**
   * Build the state that should go into the hash (whitelisted only).
   * @param {any} state
   * @returns {any}
   */
  function fromState(state) {
    /** @type {any} */
    var out = {};
    if (!state) return out;
    if (state.model) out.m = state.model;
    if (state.view) out.v = state.view;
    if (state.search) out.q = state.search;
    if (state.connection) out.cn = state.connection;
    if (Array.isArray(state.cols) && state.cols.length) out.c = state.cols.join(",");
    if (state.sort) out.s = state.sort;
    if (Array.isArray(state.filters) && state.filters.length) {
      out.f = state.filters.map(function (/** @type {any} */ f) {
        return [f.field, f.op, String(f.value === undefined ? "" : f.value)].join(":");
      }).join("~");
    }
    if (state.page && state.page > 1) out.p = state.page;
    return out;
  }

  global.StudioStateHash = {
    KEYS: KEYS, encode: encode, decode: decode, apply: apply, fromState: fromState,
  };
})(typeof window !== "undefined" ? window : globalThis);
