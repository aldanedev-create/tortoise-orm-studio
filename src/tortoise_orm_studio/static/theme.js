// @ts-check
/**
 * Theme choice: what the user picked (Light / Dark / System), and how it maps
 * onto the document.
 *
 * Pure logic — no DOM lookups beyond the object handed to `apply()`, and every
 * storage access is wrapped, because localStorage throws in Safari private
 * mode and can be missing entirely (embedded webviews, disabled cookies).
 *
 * Loaded as a normal (deferred) script; the *first paint* is handled by
 * `theme-init.js`, which must stay separate and synchronous.
 */
(function (/** @type {Window & { StudioTheme?: ThemeAPI }} */ global) {
  "use strict";

  const KEY = "studio.theme.v1";
  /** @type {ThemeChoice[]} */
  const CHOICES = ["light", "dark", "system"];

  /**
   * Coerce arbitrary input (stored value, URL param, attribute) to a choice.
   * @param {unknown} value
   * @returns {ThemeChoice}
   */
  function normalize(value) {
    if (typeof value !== "string") return "system";
    const v = value.trim().toLowerCase();
    return /** @type {ThemeChoice} */ (
      CHOICES.indexOf(/** @type {ThemeChoice} */ (v)) >= 0 ? v : "system"
    );
  }

  /**
   * The theme that will actually be painted.
   * @param {ThemeChoice} choice
   * @param {boolean} prefersDark  OS preference (matchMedia).
   * @returns {"light" | "dark"}
   */
  function resolve(choice, prefersDark) {
    const c = normalize(choice);
    if (c === "system") return prefersDark ? "dark" : "light";
    return c;
  }

  /**
   * The `data-theme` value to set, or `null` to leave the attribute off so the
   * `prefers-color-scheme` rule in app.css decides.
   * @param {ThemeChoice} choice
   * @returns {"light" | "dark" | null}
   */
  function attributeFor(choice) {
    const c = normalize(choice);
    return c === "system" ? null : c;
  }

  /**
   * Next choice when the user activates the toggle.
   * @param {ThemeChoice} choice
   * @returns {ThemeChoice}
   */
  function next(choice) {
    const i = CHOICES.indexOf(normalize(choice));
    return CHOICES[(i + 1) % CHOICES.length];
  }

  /** @returns {ThemeChoice} */
  function load() {
    try {
      return normalize(global.localStorage.getItem(KEY));
    } catch {
      return "system";
    }
  }

  /** @param {ThemeChoice} choice */
  function save(choice) {
    try {
      global.localStorage.setItem(KEY, normalize(choice));
    } catch {
      // storage unavailable or full: the choice simply does not persist
    }
  }

  /**
   * Paint a choice onto a document root.
   * @param {{ documentElement: Element }} doc
   * @param {ThemeChoice} choice
   */
  function apply(doc, choice) {
    const attr = attributeFor(choice);
    if (attr) doc.documentElement.setAttribute("data-theme", attr);
    else doc.documentElement.removeAttribute("data-theme");
  }

  global.StudioTheme = {
    KEY: KEY,
    CHOICES: CHOICES,
    normalize: normalize,
    resolve: resolve,
    attributeFor: attributeFor,
    next: next,
    load: load,
    save: save,
    apply: apply,
  };
})(typeof window !== "undefined" ? window : /** @type {any} */ (globalThis));
