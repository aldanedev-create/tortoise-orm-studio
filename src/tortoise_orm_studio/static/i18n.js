// @ts-check
/**
 * Tiny CSP-safe i18n runtime for v0.9.0.
 *
 * Locale dictionaries are plain JS files that call `register()` before the
 * Alpine component starts, so no network request or inline script is needed.
 * `t()` falls back to English and then to the key itself, making a missing
 * translation visible in tests instead of silently showing the wrong language.
 *
 * `apply(root)` translates static markup via `data-i18n*` attributes;
 * dynamic strings call `t()` from the Alpine component. Everything is written
 * with `textContent`/`setAttribute`, so no HTML from a locale file is trusted.
 */
(function (/** @type {any} */ global) {
  "use strict";

  /** @type {Record<string, Record<string, string>>} */
  var dictionaries = {};
  var current = "en";
  var FALLBACK = "en";
  var STORAGE_KEY = "studio.locale.v1";

  /** @param {string} value */
  function normalize(value) {
    var v = String(value || "").trim().replace(/_/g, "-");
    // Accept both zh-CN and zh_CN in config/storage; keep the registered key.
    var keys = Object.keys(dictionaries);
    for (var i = 0; i < keys.length; i++) {
      if (keys[i].toLowerCase() === v.toLowerCase()) return keys[i];
    }
    return v;
  }

  /**
   * Register (or extend) a locale dictionary. Later calls win per key.
   * @param {string} locale
   * @param {Record<string, string>} dict
   */
  function register(locale, dict) {
    if (!locale || !dict || typeof dict !== "object") return false;
    var key = normalize(locale);
    if (!dictionaries[key]) dictionaries[key] = {};
    Object.keys(dict).forEach(function (k) {
      dictionaries[key][k] = String(dict[k]);
    });
    return true;
  }

  /** @returns {string} */
  function locale() { return current; }

  /** @returns {string[]} */
  function available() { return Object.keys(dictionaries).sort(); }

  /**
   * @param {string} value
   * @returns {boolean} false when the locale is not registered
   */
  function setLocale(value) {
    var key = normalize(value);
    if (!dictionaries[key]) return false;
    current = key;
    var d = global.document;
    if (d && d.documentElement && typeof d.documentElement.setAttribute === "function") {
      d.documentElement.setAttribute("lang", key);
    }
    return true;
  }

  /**
   * @param {string} key
   * @param {Record<string, any>} [vars]
   * @returns {string}
   */
  function t(key, vars) {
    var text = (dictionaries[current] || {})[key];
    if (text === undefined) text = (dictionaries[FALLBACK] || {})[key];
    if (text === undefined) return key;
    if (!vars) return text;
    return text.replace(/\{(\w+)\}/g, function (whole, name) {
      return Object.prototype.hasOwnProperty.call(vars, name) ? String(vars[name]) : whole;
    });
  }

  /**
   * Translate static markup. Called once at component init; reactive x-text
   * expressions call `t()` themselves.
   * @param {any} root
   */
  function apply(root) {
    if (!root || typeof root.querySelectorAll !== "function") return 0;
    var count = 0;
    var map = [
      ["data-i18n", "textContent"],
      ["data-i18n-placeholder", "placeholder"],
      ["data-i18n-aria-label", "aria-label"],
      ["data-i18n-title", "title"],
    ];
    map.forEach(function (pair) {
      var nodes = root.querySelectorAll("[" + pair[0] + "]");
      for (var i = 0; i < nodes.length; i++) {
        var el = nodes[i];
        var value = el.getAttribute(pair[0]);
        if (!value) continue;
        var translated = t(value);
        if (pair[1] === "textContent") el.textContent = translated;
        else el.setAttribute(pair[1], translated);
        count++;
      }
    });
    return count;
  }

  /** @param {any} [storage] */
  function load(storage) {
    var s = storage || global.localStorage;
    if (!s || typeof s.getItem !== "function") return current;
    try {
      var saved = s.getItem(STORAGE_KEY);
      if (saved) setLocale(saved);
    } catch (e) { /* private mode / disabled storage */ }
    return current;
  }

  /** @param {string} value @param {any} [storage] */
  function save(value, storage) {
    var s = storage || global.localStorage;
    if (!setLocale(value)) return false;
    try {
      if (s && typeof s.setItem === "function") s.setItem(STORAGE_KEY, current);
    } catch (e) { /* storage failures must not break the UI */ }
    return true;
  }

  global.StudioI18n = {
    STORAGE_KEY: STORAGE_KEY,
    available: available, register: register, locale: locale,
    setLocale: setLocale, t: t, apply: apply, load: load, save: save,
  };
})(typeof window !== "undefined" ? window : globalThis);
