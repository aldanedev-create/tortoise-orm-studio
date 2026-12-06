// @ts-check
/**
 * Playground query history for v0.5.0 (UI program D).
 *
 * A small, pure wrapper over a Storage-like object. Only query *shape* is
 * stored (model, filters, search, sort, limit, timestamp) — never row data.
 * Storage failures (disabled/quota) degrade to an in-memory list so the UI
 * never breaks. Testable in `node --test` with a fake storage.
 *
 * Types: QueryHistoryAPI in _types.d.ts.
 */
(function (/** @type {any} */ global) {
  "use strict";

  var KEY = "studio.query-history.v1";
  var MAX = 20;

  /**
   * @param {{ getItem(k: string): string|null, setItem(k: string, v: string): void }|null} [storage]
   * @returns {QueryHistoryAPI}
   */
  function create(storage) {
    var store = storage || null;
    /** @type {any[]} */
    var memory = [];

    function read() {
      if (!store) return memory.slice();
      try {
        var raw = store.getItem(KEY);
        var parsed = raw ? JSON.parse(raw) : [];
        return Array.isArray(parsed) ? parsed : [];
      } catch (e) { return memory.slice(); }
    }

    /** @param {any[]} list */
    function write(list) {
      memory = list.slice();
      if (!store) return;
      try { store.setItem(KEY, JSON.stringify(list)); }
      catch (e) { /* storage disabled: keep the in-memory copy */ }
    }

    /** @returns {any[]} newest first */
    function list() { return read(); }

    /**
     * @param {{ model: string, filters?: any, search?: string, sort?: string, limit?: any }} spec
     * @returns {any[]}
     */
    function add(spec) {
      var entry = {
        model: String(spec.model || ""),
        filters: spec.filters === undefined ? [] : spec.filters,
        search: spec.search || "",
        sort: spec.sort || "",
        limit: spec.limit,
        at: Date.now(),
      };
      var all = read();
      // Drop an older duplicate with the same query shape.
      all = all.filter(function (/** @type {any} */ e) {
        return !(
          e.model === entry.model &&
          JSON.stringify(e.filters) === JSON.stringify(entry.filters) &&
          (e.search || "") === entry.search &&
          (e.sort || "") === entry.sort &&
          e.limit === entry.limit
        );
      });
      all.unshift(entry);
      if (all.length > MAX) all = all.slice(0, MAX);
      write(all);
      return all;
    }

    /** @returns {any[]} */
    function clear() { write([]); return []; }

    return { list: list, add: add, clear: clear, KEY: KEY, MAX: MAX };
  }

  global.StudioQueryHistory = { create: create };
})(typeof window !== "undefined" ? window : globalThis);
