// @ts-check
/**
 * Pure tab-state machine for the studio UI (program G1, v0.3.3).
 *
 * No DOM, no storage, no Alpine: every operation is a plain function over a
 * plain object, so the whole feature is testable with `node --test`. Storage
 * is done by `serialise`/`restore`, which whitelist state keys so **no row
 * data is ever persisted** (only model keys, filters, sort, page, columns,
 * selection and scroll position).
 *
 * Types: TabState, Tab, TabStore from _types.d.ts.
 */
(function (/** @type {any} */ global) {
  "use strict";

  var DEFAULT_CAP = 12;

  /** State keys that may be persisted or round-tripped through the URL hash. */
  var STATE_KEYS = [
    "view", "model", "filters", "sort", "page", "limit", "search",
    "cols", "hiddenCols", "selectedPk", "scroll", "connection",
    "playgroundModel", "playgroundFilters", "playgroundSearch", "playgroundSort",
  ];

  /**
   * @param {any} state
   * @returns {TabState}
   */
  function cleanState(state) {
    /** @type {any} */
    var out = {};
    for (var key of STATE_KEYS) {
      if (state && Object.prototype.hasOwnProperty.call(state, key)) {
        var value = state[key];
        // Never keep row objects, even if a caller tries to sneak them in.
        if (key === "selectedPk" && value && typeof value === "object") {
          // A caller may pass a whole row; keep only its primary key. Rows
          // from the API carry `_pk`, but accept `pk`/`id` too.
          out[key] = value._pk !== undefined ? value._pk
            : value.pk !== undefined ? value.pk
            : value.id !== undefined ? value.id : null;
        } else if (key === "cols" && Array.isArray(value)) {
          out[key] = value.filter(function (/** @type {any} */ x) { return typeof x === "string"; });
        } else if (key === "filters" && Array.isArray(value)) {
          out[key] = value.filter(function (/** @type {any} */ f) {
            return f && typeof f.field === "string" && typeof f.op === "string";
          });
        } else {
          out[key] = value;
        }
      }
    }
    return /** @type {TabState} */ (out);
  }

  /**
   * @returns {string}
   */
  function newId() {
    return "t" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }

  /**
   * @param {number} [cap]
   * @returns {TabStore}
   */
  function create(cap) {
    return {
      tabs: [],
      activeId: null,
      split: false,
      cap: typeof cap === "number" && cap > 0 ? cap : DEFAULT_CAP,
      error: null,
    };
  }

  /**
   * @param {TabStore} store
   * @returns {Tab | undefined}
   */
  function active(store) {
    return store.tabs.find(function (/** @type {Tab} */ t) { return t.id === store.activeId; });
  }

  /**
   * A short human title derived only from the whitelisted state.
   * @param {TabState} state
   * @returns {string}
   */
  function titleFor(state) {
    if (state.view === "playground") return "Playground";
    if (state.view === "er") return "ER diagram";
    if (state.view === "migrations") return "Migrations";
    if (state.view === "audit") return "Audit";
    if (state.model) return state.model.split(".").pop() || state.model;
    return "New tab";
  }

  /**
   * Add a tab. Returns a NEW store (never mutates the argument), the new tab
   * and an error message when the cap is reached.
   * @param {TabStore} store
   * @param {any} state
   * @param {{ activate?: boolean, pane?: number, force?: boolean }} [opts]
   * @returns {{ store: TabStore, tab: Tab | null, error: string | null }}
   */
  function add(store, state, opts) {
    var options = opts || {};
    if (store.tabs.length >= store.cap && !options.force) {
      return {
        store: store, tab: null,
        error: "Tab limit reached (" + store.cap + "). Close a tab first.",
      };
    }
    /** @type {Tab} */
    var tab = {
      id: newId(),
      title: titleFor(cleanState(state)),
      state: cleanState(state),
      pinned: false,
      pane: options.pane === 1 ? 1 : 0,
      dirty: false,
    };
    var tabs = store.tabs.concat([tab]);
    return {
      store: {
        tabs: tabs,
        activeId: options.activate === false ? store.activeId : tab.id,
        split: store.split,
        cap: store.cap,
        error: null,
      },
      tab: tab,
      error: null,
    };
  }

  /**
   * Duplicate a tab with a deep-cloned state (state isolation between tabs).
   * @param {TabStore} store
   * @param {string} id
   * @returns {{ store: TabStore, tab: Tab | null, error: string | null }}
   */
  function duplicate(store, id) {
    var source = store.tabs.find(function (/** @type {Tab} */ t) { return t.id === id; });
    if (!source) return { store: store, tab: null, error: "No such tab" };
    return add(store, JSON.parse(JSON.stringify(source.state)), { pane: source.pane });
  }

  /**
   * Close a tab. Pinned tabs are kept unless `force` is set. The active tab
   * falls to its neighbour (left first, then right).
   * @param {TabStore} store
   * @param {string} id
   * @param {{ force?: boolean }} [opts]
   * @returns {{ store: TabStore, error: string | null }}
   */
  function close(store, id, opts) {
    var tab = store.tabs.find(function (/** @type {Tab} */ t) { return t.id === id; });
    if (!tab) return { store: store, error: "No such tab" };
    if (tab.pinned && !(opts && opts.force)) {
      return { store: store, error: "Tab is pinned" };
    }
    var index = store.tabs.indexOf(tab);
    var tabs = store.tabs.filter(function (/** @type {Tab} */ t) { return t.id !== id; });
    var nextActive = store.activeId;
    if (store.activeId === id) {
      // Prefer the left neighbour, then the right one.
      var neighbour = tabs[index - 1] || tabs[index] || tabs[0];
      nextActive = neighbour ? neighbour.id : null;
    }
    return {
      store: {
        tabs: tabs, activeId: nextActive, split: store.split,
        cap: store.cap, error: null,
      },
      error: null,
    };
  }

  /**
   * Move a tab to a new index. Order is stable for all other tabs.
   * @param {TabStore} store
   * @param {string} id
   * @param {number} toIndex
   * @returns {TabStore}
   */
  function move(store, id, toIndex) {
    var from = store.tabs.findIndex(function (/** @type {Tab} */ t) { return t.id === id; });
    if (from < 0) return store;
    var target = Math.max(0, Math.min(store.tabs.length - 1, toIndex));
    var tabs = store.tabs.slice();
    var item = /** @type {Tab} */ (tabs.splice(from, 1)[0]);
    tabs.splice(target, 0, item);
    return {
      tabs: tabs, activeId: store.activeId, split: store.split,
      cap: store.cap, error: null,
    };
  }

  /** @param {TabStore} store @param {string} id @returns {TabStore} */
  function togglePin(store, id) {
    return {
      tabs: store.tabs.map(function (/** @type {Tab} */ t) {
        return t.id === id ? { id: t.id, title: t.title, state: t.state,
          pinned: !t.pinned, pane: t.pane, dirty: t.dirty } : t;
      }),
      activeId: store.activeId, split: store.split, cap: store.cap, error: null,
    };
  }

  /** @param {TabStore} store @param {string} id @returns {TabStore} */
  function activate(store, id) {
    if (!store.tabs.some(function (/** @type {Tab} */ t) { return t.id === id; })) return store;
    return { tabs: store.tabs, activeId: id, split: store.split, cap: store.cap, error: null };
  }

  /** @param {TabStore} store @param {boolean} on @returns {TabStore} */
  function setSplit(store, on) {
    return { tabs: store.tabs, activeId: store.activeId,
      split: !!on, cap: store.cap, error: null };
  }

  /**
   * @param {TabStore} store @param {string} id @param {number} pane
   * @returns {TabStore}
   */
  function setPane(store, id, pane) {
    return {
      tabs: store.tabs.map(function (/** @type {Tab} */ t) {
        return t.id === id ? { id: t.id, title: t.title, state: t.state,
          pinned: t.pinned, pane: pane === 1 ? 1 : 0, dirty: t.dirty } : t;
      }),
      activeId: store.activeId, split: store.split, cap: store.cap, error: null,
    };
  }

  /**
   * Patch a tab's state. Row objects are stripped by cleanState.
   * @param {TabStore} store @param {string} id @param {any} patch
   * @returns {TabStore}
   */
  function updateState(store, id, patch) {
    return {
      tabs: store.tabs.map(function (/** @type {Tab} */ t) {
        if (t.id !== id) return t;
        var merged = /** @type {any} */ ({});
        for (var k of Object.keys(t.state)) merged[k] = /** @type {any} */ (t.state)[k];
        for (var k2 of Object.keys(patch || {})) merged[k2] = patch[k2];
        return { id: t.id, title: titleFor(cleanState(merged)), state: cleanState(merged),
          pinned: t.pinned, pane: t.pane, dirty: t.dirty };
      }),
      activeId: store.activeId, split: store.split, cap: store.cap, error: null,
    };
  }

  /**
   * Mark a tab dirty/clean (hooks into the v0.5.0 staged-changes guard).
   * @param {TabStore} store @param {string} id @param {boolean} dirty
   * @returns {TabStore}
   */
  function setDirty(store, id, dirty) {
    return {
      tabs: store.tabs.map(function (/** @type {Tab} */ t) {
        return t.id === id ? { id: t.id, title: t.title, state: t.state,
          pinned: t.pinned, pane: t.pane, dirty: !!dirty } : t;
      }),
      activeId: store.activeId, split: store.split, cap: store.cap, error: null,
    };
  }

  /**
   * Persist only whitelisted data — never row values.
   * @param {TabStore} store
   * @returns {string}
   */
  function serialise(store) {
    return JSON.stringify({
      version: 1,
      cap: store.cap,
      split: store.split,
      activeId: store.activeId,
      tabs: store.tabs.map(function (/** @type {Tab} */ t) {
        return { id: t.id, title: t.title, state: t.state, pinned: t.pinned, pane: t.pane };
      }),
    });
  }

  /**
   * Restore from JSON. Tolerates malformed input and always returns a
   * usable store. `dirty` is intentionally not persisted.
   * @param {string | null} json
   * @param {number} [cap]
   * @returns {TabStore}
   */
  function restore(json, cap) {
    var store = create(cap);
    if (!json) return store;
    /** @type {any} */
    var data;
    try { data = JSON.parse(json); } catch (e) { return store; }
    if (!data || !Array.isArray(data.tabs)) return store;
    var seen = Object.create(null);
    /** @type {Tab[]} */
    var tabs = [];
    for (var t of data.tabs) {
      if (!t || typeof t.id !== "string" || seen[t.id]) continue;
      seen[t.id] = true;
      if (tabs.length >= store.cap) break;
      tabs.push({
        id: t.id,
        title: typeof t.title === "string" ? t.title : titleFor(cleanState(t.state)),
        state: cleanState(t.state),
        pinned: !!t.pinned,
        pane: t.pane === 1 ? 1 : 0,
        dirty: false,
      });
    }
    var active = tabs.some(function (/** @type {Tab} */ t) { return t.id === data.activeId; })
      ? data.activeId : (tabs[0] ? tabs[0].id : null);
    return {
      tabs: tabs, activeId: active, split: !!data.split,
      cap: store.cap, error: null,
    };
  }

  /**
   * Save into a storage-like object, swallowing quota/permission errors.
   * @param {TabStore} store
   * @param {any} storage
   * @param {string} [key]
   * @returns {boolean}
   */
  function save(store, storage, key) {
    try {
      if (!storage) return false;
      storage.setItem(key || "studio.tabs.v1", serialise(store));
      return true;
    } catch (e) {
      return false;
    }
  }

  /**
   * Load from a storage-like object, swallowing errors.
   * @param {any} storage
   * @param {number} [cap]
   * @param {string} [key]
   * @returns {TabStore}
   */
  function load(storage, cap, key) {
    try {
      if (!storage) return create(cap);
      return restore(storage.getItem(key || "studio.tabs.v1"), cap);
    } catch (e) {
      return create(cap);
    }
  }

  global.StudioTabs = {
    DEFAULT_CAP: DEFAULT_CAP, STATE_KEYS: STATE_KEYS,
    create: create, active: active, add: add, duplicate: duplicate, close: close,
    move: move, togglePin: togglePin, activate: activate, setSplit: setSplit,
    setPane: setPane, updateState: updateState, setDirty: setDirty,
    serialise: serialise, restore: restore, save: save, load: load,
    cleanState: cleanState, titleFor: titleFor,
  };
})(typeof window !== "undefined" ? window : globalThis);
