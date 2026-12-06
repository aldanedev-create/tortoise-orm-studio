// @ts-check
/**
 * Pure keyboard-shortcut matching and fuzzy command-palette search (v0.3.3).
 *
 * No DOM: `match()` takes a plain keydown-like object, `ignoreTyping()`
 * implements the "do not steal keys from inputs" rule, and `search()` is a
 * small deterministic fuzzy scorer. The DOM wiring lives in app.js/palette.js.
 */
(function (/** @type {any} */ global) {
  "use strict";

  /**
   * Keys that mean "the user is typing". Shortcuts must be ignored there.
   * @param {any} target
   * @returns {boolean}
   */
  function ignoreTyping(target) {
    if (!target) return false;
    var tag = String(target.tagName || "").toLowerCase();
    if (tag === "input" || tag === "textarea" || tag === "select") return true;
    return target.isContentEditable === true;
  }

  /**
   * Normalise a keydown event into a comparable shortcut string.
   * Modifiers are ordered consistently: ctrl+meta+alt+shift+key.
   * @param {{ key?: string, code?: string, ctrlKey?: boolean, metaKey?: boolean,
   *          altKey?: boolean, shiftKey?: boolean }} ev
   * @returns {string}
   */
  function normalise(ev) {
    var parts = [];
    if (ev.ctrlKey) parts.push("ctrl");
    if (ev.metaKey) parts.push("meta");
    if (ev.altKey) parts.push("alt");
    var key = ev.key || ev.code || "";
    // Shift is implied by a printable character: '?' needs Shift on most
    // layouts, and 'J' should still trigger the 'j' shortcut. Keeping Shift
    // here would make both unusable, so only record it for named keys.
    if (!(key.length === 1) && ev.shiftKey) parts.push("shift");
    parts.push(key.toLowerCase());
    return parts.join("+");
  }

  /**
   * A two-key chord like "g m" is tracked as a pending prefix. This helper
   * returns the prefix a key could start, or null.
   * @param {string} combo
   * @returns {string | null}
   */
  function chordPrefix(combo) {
    var parts = combo.split("+");
    if (parts.length === 1 && parts[0].length === 1 && /[a-z]/.test(parts[0])) return parts[0];
    return null;
  }

  /**
   * Match a keydown against a table of shortcuts. Each entry is
   * `{ keys: string[], action: string }`. Two-key chords are expressed as
   * `"g m"` and tracked by passing `pending` (the previous lone key).
   * @param {{ key?: string, code?: string, ctrlKey?: boolean, metaKey?: boolean,
   *          altKey?: boolean, shiftKey?: boolean }} ev
   * @param {Array<{ keys: string[], action: string }>} table
   * @param {string | null} [pending]
   * @returns {{ action: string | null, pending: string | null }}
   */
  function match(ev, table, pending) {
    var combo = normalise(ev);
    // Exact single-chord shortcuts win first.
    for (var entry of table) {
      for (var keys of entry.keys) {
        if (keys !== combo && !(pending && keys === pending + " " + combo)) continue;
        return { action: entry.action, pending: null };
      }
    }
    // Otherwise, remember a lone letter that starts a chord ("g m", "?").
    var prefix = chordPrefix(combo);
    var startsChord = table.some(function (/** @type {any} */ e) {
      return e.keys.some(function (/** @type {string} */ k) { return k.startsWith(prefix + " "); });
    });
    return { action: null, pending: prefix && startsChord ? prefix : null };
  }

  /**
   * Subsequence fuzzy score. Returns -1 when `query` is not a subsequence of
   * `text`. Higher is better; consecutive and word-start matches score more.
   * @param {string} text
   * @param {string} query
   * @returns {number}
   */
  function score(text, query) {
    var t = text.toLowerCase();
    var q = query.toLowerCase().trim();
    if (!q) return 0;
    var total = 0, pos = 0, streak = 0;
    for (var i = 0; i < q.length; i++) {
      var ch = q[i];
      var found = t.indexOf(ch, pos);
      if (found < 0) return -1;
      if (found === pos && i > 0) { streak += 1; total += 4 + streak * 2; }
      else { streak = 0; total += 1; }
      if (found === 0 || /[\s._/-]/.test(t[found - 1] || "")) total += 6;
      pos = found + 1;
    }
    return total - t.length * 0.01;             // prefer shorter targets
  }

  /**
   * Fuzzy-search a list of commands; returns the best matches in order.
   * @template {{ title: string }} T
   * @param {T[]} items
   * @param {string} query
   * @param {number} [limit]
   * @returns {T[]}
   */
  function search(items, query, limit) {
    var ranked = items.map(function (/** @type {any} */ item) {
      return { item: item, s: score(item.title, query) };
    }).filter(function (/** @type {any} */ r) { return r.s >= 0; });
    ranked.sort(function (/** @type {any} */ a, /** @type {any} */ b) { return b.s - a.s; });
    return ranked.slice(0, limit || 20).map(function (/** @type {any} */ r) { return r.item; });
  }

  /**
   * The default shortcut table (program B). Each action is handled by app.js.
   * @returns {Array<{ keys: string[], action: string }>}
   */
  function defaults() {
    return [
      { keys: ["ctrl+k", "meta+k"], action: "palette" },
      { keys: ["/"], action: "search" },
      { keys: ["j"], action: "down" },
      { keys: ["k"], action: "up" },
      { keys: ["enter"], action: "open" },
      { keys: ["escape"], action: "close" },
      { keys: ["g m"], action: "models" },
      { keys: ["?"], action: "help" },
    ];
  }

  global.StudioShortcuts = {
    ignoreTyping: ignoreTyping, normalise: normalise, chordPrefix: chordPrefix,
    match: match, score: score, search: search, defaults: defaults,
  };
})(typeof window !== "undefined" ? window : globalThis);
