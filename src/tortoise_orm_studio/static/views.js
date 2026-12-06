// @ts-check
/**
 * Saved views — localStorage persistence only.
 *
 * The API is intentionally tiny: load/save/remove plus a serialize helper.
 * No app state lives here; app.js owns the current state, calls these
 * functions to persist or recall snapshots.
 *
 * Storage key: ``studio.savedViews.v1``
 * Shape: ``{[name]: SavedView}``  — see _types.d.ts.
 */

(function (/** @type {Window & { StudioViews?: ViewsAPI }} */ global) {
  "use strict";

  const KEY = "studio.savedViews.v1";

  /** @returns {SavedViews} */
  function load() {
    try {
      const raw = global.localStorage.getItem(KEY);
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
      return /** @type {SavedViews} */ (parsed);
    } catch {
      return {};
    }
  }

  /** @param {SavedViews} views */
  function save(views) {
    try {
      global.localStorage.setItem(KEY, JSON.stringify(views));
    } catch {
      // quota exceeded or unavailable — silent
    }
  }

  /** @param {string} name */
  function remove(name) {
    const views = load();
    delete views[name];
    save(views);
  }

  /**
   * @param {{
   *   name: string; current: string; filters: FilterPredicate[];
   *   sort: string; search: string; cols: string[];
   *   allCols: string[]; hiddenCols: Record<string, boolean>;
   * }} state
   * @returns {SavedView}
   */
  function serialize(state) {
    return {
      name: state.name,
      model: state.current,
      filters: (state.filters || []).slice(),
      sort: state.sort || "",
      search: state.search || "",
      cols: (state.cols || []).slice(),
      allCols: (state.allCols || []).slice(),
      hiddenCols: { ...(state.hiddenCols || {}) },
      savedAt: new Date().toISOString(),
    };
  }

  global.StudioViews = { load: load, save: save, remove: remove, serialize: serialize };
})(window);
