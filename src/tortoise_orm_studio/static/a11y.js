// @ts-check
/**
 * Accessibility primitives for v0.5.0 (UI program E groundwork).
 *
 * Pure DOM helpers shared by the detail drawer, modal pickers and the command
 * palette: focusable discovery, a Tab focus trap, focus save/return and a
 * reduced-motion query. No state, no network, no inline handlers — fully
 * testable in jsdom.
 *
 * Types: A11yAPI in _types.d.ts.
 */
(function (/** @type {any} */ global) {
  "use strict";

  var FOCUSABLE = [
    "a[href]", "area[href]",
    "input:not([disabled]):not([type=hidden])",
    "select:not([disabled])", "textarea:not([disabled])", "button:not([disabled])",
    "iframe", "object", "embed", "[contenteditable]",
    '[tabindex]:not([tabindex="-1"])',
  ].join(",");

  /**
   * Focusable descendants of `root`, in DOM order, excluding aria-hidden
   * subtrees and disabled controls. jsdom has no layout, so visibility is not
   * inferred from geometry (callers hide via `x-show`, not display toggles).
   * @param {any} root
   * @returns {HTMLElement[]}
   */
  function focusable(root) {
    if (!root || typeof root.querySelectorAll !== "function") return [];
    /** @type {HTMLElement[]} */
    var out = [];
    var nodes = root.querySelectorAll(FOCUSABLE);
    for (var i = 0; i < nodes.length; i++) {
      var el = /** @type {HTMLElement} */ (nodes[i]);
      if (el.hasAttribute("disabled")) continue;
      if (el.getAttribute("aria-hidden") === "true") continue;
      // Skip nodes hidden by an ancestor with aria-hidden or the hidden attr.
      var hidden = false;
      var p = /** @type {HTMLElement|null} */ (el.parentElement);
      while (p && p !== root) {
        if (p.getAttribute("aria-hidden") === "true" || p.hasAttribute("hidden")) { hidden = true; break; }
        p = p.parentElement;
      }
      if (!hidden) out.push(el);
    }
    return out;
  }

  /** @returns {HTMLElement|null} */
  function saveFocus() {
    var d = global.document;
    var a = d && d.activeElement;
    return a && a !== d.body ? /** @type {HTMLElement} */ (a) : null;
  }

  /**
   * @param {HTMLElement|null} el
   * @returns {boolean} true if focus was restored
   */
  function restoreFocus(el) {
    if (!el || typeof el.focus !== "function") return false;
    // A node removed from the document can no longer receive focus.
    if (typeof el.isConnected === "boolean" && !el.isConnected) return false;
    el.focus();
    return true;
  }

  /**
   * Trap Tab focus inside `root`. Returns true when the event was handled
   * (wrap-around), so the caller can preventDefault.
   * @param {any} root
   * @param {KeyboardEvent} ev
   * @returns {boolean}
   */
  function trapFocus(root, ev) {
    if (!root || !ev || ev.key !== "Tab") return false;
    var items = focusable(root);
    if (!items.length) {
      if (typeof root.focus === "function") root.focus();
      return true;
    }
    var first = items[0];
    var last = items[items.length - 1];
    var active = global.document && global.document.activeElement;
    if (ev.shiftKey) {
      if (active === first || !root.contains(active)) {
        last.focus();
        return true;
      }
    } else if (active === last || !root.contains(active)) {
      first.focus();
      return true;
    }
    return false;
  }

  /**
   * @param {Document} [doc]
   * @returns {boolean}
   */
  function reducedMotion(doc) {
    var d = doc || global.document;
    var w = global.window || (d && d.defaultView);
    if (!w || typeof w.matchMedia !== "function") return false;
    try { return !!w.matchMedia("(prefers-reduced-motion: reduce)").matches; }
    catch (e) { return false; }
  }

  global.StudioA11y = {
    focusable: focusable, saveFocus: saveFocus, restoreFocus: restoreFocus,
    trapFocus: trapFocus, reducedMotion: reducedMotion,
  };
})(typeof window !== "undefined" ? window : globalThis);
