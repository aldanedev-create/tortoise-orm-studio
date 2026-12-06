// @ts-check
/**
 * Pure inline cell-edit state machine for v0.5.0 (UI program D).
 *
 * No DOM, no network: a double-clicked cell opens an edit session reusing the
 * typed widgets; committing produces a pending-store `update` spec (so inline
 * edits flow through the same staged-saves / batch path) or a revert spec on
 * undo. Everything here is a plain function over a plain object, testable with
 * `node --test`. Toast feedback and DOM rendering stay in app.js.
 *
 * Types: InlineEditState, InlineEditAPI in _types.d.ts.
 */
(function (/** @type {any} */ global) {
  "use strict";

  /** @returns {{ active: any, last: any }} */
  function create() {
    return { active: null, last: null };
  }

  /** @param {{ active: any, last: any }} state */
  function isEditing(state) {
    return !!state.active;
  }

  /**
   * Open an edit session for one cell.
   * @param {{ active: any, last: any }} state
   * @param {{ model: string, pk: any, col: string, value: any }} spec
   * @returns {{ active: any, last: any }}
   */
  function begin(state, spec) {
    if (!spec || !spec.model || spec.pk === null || spec.pk === undefined || !spec.col) {
      throw new Error("model, pk and col are required to begin an inline edit");
    }
    return {
      active: { model: spec.model, pk: spec.pk, col: spec.col, value: spec.value, before: spec.value },
      last: state.last,
    };
  }

  /**
   * Update the in-progress value (fired by the typed widget's onChange).
   * @param {{ active: any, last: any }} state
   * @param {any} value
   * @returns {{ active: any, last: any }}
   */
  function change(state, value) {
    if (!state.active) return state;
    return { active: Object.assign({}, state.active, { value: value }), last: state.last };
  }

  /**
   * Close the current session without committing.
   * @param {{ active: any, last: any }} state
   * @returns {{ active: any, last: any }}
   */
  function cancel(state) {
    return { active: null, last: state.last };
  }

  /**
   * Commit the active cell. Returns a pending-store update spec, or null when
   * the value is unchanged (no write needed).
   * @param {{ active: any, last: any }} state
   * @returns {{ state: { active: any, last: any }, spec: any, changed: boolean }}
   */
  function commit(state) {
    var a = state.active;
    if (!a) return { state: state, spec: null, changed: false };
    /** @type {{ active: any, last: any }} */
    var nextState = { active: null, last: Object.assign({}, a) };
    if (JSON.stringify(a.value) === JSON.stringify(a.before)) {
      return { state: nextState, spec: null, changed: false };
    }
    /** @type {any} */
    var spec = {
      op: "update", model: a.model, pk: a.pk,
      data: {}, before: {},
    };
    spec.data[a.col] = a.value;
    spec.before[a.col] = a.before;
    return { state: nextState, spec: spec, changed: true };
  }

  /**
   * Undo the last committed inline edit. Returns a pending-store update spec
   * that restores the original value, or null when there is nothing to undo.
   * Undo is single-level: the last commit is cleared after it is returned.
   * @param {{ active: any, last: any }} state
   * @returns {{ state: { active: any, last: any }, spec: any }}
   */
  function undo(state) {
    var last = state.last;
    if (!last) return { state: state, spec: null };
    /** @type {any} */
    var spec = { op: "update", model: last.model, pk: last.pk, data: {}, before: {} };
    spec.data[last.col] = last.before;
    spec.before[last.col] = last.value;
    return { state: { active: null, last: null }, spec: spec };
  }

  global.StudioInlineEdit = {
    create: create, isEditing: isEditing, begin: begin, change: change,
    cancel: cancel, commit: commit, undo: undo,
  };
})(typeof window !== "undefined" ? window : globalThis);
