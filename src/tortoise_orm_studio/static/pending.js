// @ts-check
/**
 * Pure staged-changes store for v0.5.0 (UI program G2).
 *
 * No DOM, no storage, no network: every operation is a plain function over a
 * plain object, so the whole feature is testable with `node --test`. The store
 * only describes writes; `requestBody()` maps it to the `/api/v1/batch`
 * contract. Nothing here ever talks to the server or persists row data.
 *
 * Types: PendingStore, PendingChange, BatchOp, BatchRequest in _types.d.ts.
 */
(function (/** @type {any} */ global) {
  "use strict";

  /**
   * @typedef {"create"|"update"|"delete"|"m2m_add"|"m2m_remove"} BatchOpName
   * @typedef {{ id: string, seq: number, op: BatchOpName, model: string,
   *   pk?: string, data?: Record<string, any>, before?: Record<string, any>,
   *   expected?: Record<string, any>, rel?: string, ids?: string[] }} PendingChange
   * @typedef {{ changes: PendingChange[], seq: number }} PendingStore
   */

  /** @returns {PendingStore} */
  function create() {
    return { changes: [], seq: 0 };
  }

  /** @param {PendingStore} store @returns {boolean} */
  function isDirty(store) {
    return store.changes.length > 0;
  }

  /**
   * Stringify a primary key without losing leading zeroes.
   * @param {any} pk
   * @returns {string}
   */
  function pkString(pk) {
    return pk === null || pk === undefined ? "" : String(pk);
  }

  /**
   * @param {any[]} ids
   * @returns {string[]}
   */
  function idList(ids) {
    /** @type {string[]} */
    var out = [];
    for (var i = 0; i < ids.length; i++) {
      var s = String(ids[i]);
      if (out.indexOf(s) < 0) out.push(s);
    }
    return out;
  }

  /**
   * Stage one write. Re-staging an update or delete for the same row merges
   * into the existing change, so the panel shows one diff per row. A delete
   * supersedes a staged update; a staged m2m add/remove merges by relation and
   * cancels out the inverse operation for the same targets.
   *
   * @param {PendingStore} store
   * @param {any} spec
   * @returns {{ store: PendingStore, change: PendingChange | null, coalesced: boolean }}
   */
  function stage(store, spec) {
    var op = /** @type {BatchOpName} */ (spec && spec.op);
    if (!spec || ["create", "update", "delete", "m2m_add", "m2m_remove"].indexOf(op) < 0) {
      throw new Error("unknown batch operation: " + op);
    }
    if (typeof spec.model !== "string" || !spec.model) {
      throw new Error("operation.model is required");
    }
    if (op !== "create" && (spec.pk === null || spec.pk === undefined || spec.pk === "")) {
      throw new Error("operation.pk is required for " + op);
    }

    var changes = store.changes.slice();
    var seq = store.seq;
    var pk = pkString(spec.pk);
    var next = function () {
      seq += 1;
      return "p" + seq.toString(36);
    };
    var coalesced = false;
    var change = /** @type {PendingChange} */ ({ id: next(), seq: seq, op: op, model: spec.model });

    if (op === "create") {
      change.data = Object.assign({}, spec.data || {});
      change.before = {};
      changes.push(change);
    } else if (op === "update") {
      var existing = changes.find(function (/** @type {PendingChange} */ c) {
        return c.op === "update" && c.model === spec.model && c.pk === pk;
      });
      if (existing) {
        existing.data = Object.assign({}, existing.data || {}, spec.data || {});
        if (spec.expected) existing.expected = Object.assign({}, existing.expected || {}, spec.expected);
        change = existing;
        coalesced = true;
      } else {
        change.pk = pk;
        change.data = Object.assign({}, spec.data || {});
        change.before = Object.assign({}, spec.before || {});
        if (spec.expected) change.expected = Object.assign({}, spec.expected);
        changes.push(change);
      }
    } else if (op === "delete") {
      var priorUpdate = changes.findIndex(function (/** @type {PendingChange} */ c) {
        return c.op === "update" && c.model === spec.model && c.pk === pk;
      });
      if (priorUpdate >= 0) changes.splice(priorUpdate, 1);
      var priorDelete = changes.find(function (/** @type {PendingChange} */ c) {
        return c.op === "delete" && c.model === spec.model && c.pk === pk;
      });
      if (priorDelete) {
        change = priorDelete;
        coalesced = true;
      } else {
        change.pk = pk;
        change.before = Object.assign({}, spec.before || {});
        changes.push(change);
      }
    } else {
      // m2m_add / m2m_remove
      change.pk = pk;
      change.rel = spec.rel;
      change.ids = idList(spec.ids || []);
      var inverse = op === "m2m_add" ? "m2m_remove" : "m2m_add";
      var opposite = changes.find(function (/** @type {PendingChange} */ c) {
        return c.op === inverse && c.model === spec.model && c.pk === pk && c.rel === spec.rel;
      });
      if (opposite && opposite.ids) {
        // An add then a remove of the same target is a no-op: cancel the
        // overlap from both changes, then drop whichever becomes empty.
        var overlap = change.ids.filter(function (/** @type {string} */ id) {
          return opposite.ids && opposite.ids.indexOf(id) >= 0;
        });
        opposite.ids = opposite.ids.filter(function (/** @type {string} */ id) {
          return overlap.indexOf(id) < 0;
        });
        change.ids = change.ids.filter(function (/** @type {string} */ id) {
          return overlap.indexOf(id) < 0;
        });
        if (!opposite.ids.length) {
          changes.splice(changes.indexOf(opposite), 1);
        }
      }
      var same = changes.find(function (/** @type {PendingChange} */ c) {
        return c.op === op && c.model === spec.model && c.pk === pk && c.rel === spec.rel;
      });
      if (same && same.ids) {
        same.ids = idList(same.ids.concat(change.ids));
        change = same;
        coalesced = true;
      } else if (change.ids.length) {
        changes.push(change);
      }
    }

    return { store: { changes: changes, seq: seq }, change: change, coalesced: coalesced };
  }

  /**
   * @param {PendingStore} store
   * @param {string} id
   * @returns {PendingStore}
   */
  function discard(store, id) {
    return {
      seq: store.seq,
      changes: store.changes.filter(function (/** @type {PendingChange} */ c) { return c.id !== id; }),
    };
  }

  /** @param {PendingStore} store @returns {PendingStore} */
  function discardAll(store) {
    return { changes: [], seq: store.seq };
  }

  /** @param {PendingStore} store @returns {PendingStore} */
  function undo(store) {
    if (!store.changes.length) return store;
    var last = store.changes[store.changes.length - 1];
    return discard(store, last.id);
  }

  /**
   * Field-level diff for the Pending changes panel.
   * @param {PendingChange} change
   * @returns {{ field: string, before: any, after: any }[]}
   */
  function diff(change) {
    /** @type {{ field: string, before: any, after: any }[]} */
    var out = [];
    var data = change.data || {};
    var before = change.before || {};
    if (change.op === "delete") return out;
    for (var field of Object.keys(data)) {
      var after = data[field];
      var prior = before[field];
      if (JSON.stringify(prior) !== JSON.stringify(after)) {
        out.push({ field: field, before: prior === undefined ? null : prior, after: after });
      }
    }
    return out;
  }

  /**
   * Map the store to the POST /api/v1/batch request body. UI-only keys
   * (`id`, `seq`, `before`) never leave the browser.
   *
   * @param {PendingStore} store
   * @param {string} [connection]
   * @returns {BatchRequest}
   */
  function requestBody(store, connection) {
    /** @type {any[]} */
    var operations = [];
    for (var change of store.changes) {
      /** @type {any} */
      var op = { op: change.op, model: change.model };
      if (change.pk !== undefined) op.pk = change.pk;
      if (change.data !== undefined) op.data = change.data;
      if (change.expected !== undefined) op.expected = change.expected;
      if (change.rel !== undefined) op.rel = change.rel;
      if (change.ids !== undefined) op.ids = change.ids.slice();
      operations.push(op);
    }
    /** @type {BatchRequest} */
    var body = { operations: operations };
    if (connection) body.connection = connection;
    return body;
  }

  global.StudioPending = {
    create: create, isDirty: isDirty, stage: stage, discard: discard,
    discardAll: discardAll, undo: undo, diff: diff, requestBody: requestBody,
  };
})(typeof window !== "undefined" ? window : globalThis);
