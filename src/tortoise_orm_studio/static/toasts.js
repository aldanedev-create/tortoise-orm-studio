// @ts-check
/**
 * CSP-safe toast notifications.
 *
 * window.StudioToasts.show(message, kind) — kind is 'info'|'success'|'warn'|'error'.
 * Auto-dismisses after 4s; caps visible at 5; × button to dismiss early.
 * No eval, no inline handlers, textContent only.
 *
 * Type (ToastsAPI) lives in _types.d.ts.
 */

(function (/** @type {Window & { StudioToasts?: ToastsAPI }} */ global) {
  "use strict";

  const DURATION_MS = 4000;
  const MAX_VISIBLE = 5;
  /** @type {HTMLElement|null} */
  let container = null;

  /** @returns {HTMLElement} */
  function ensureContainer() {
    if (container && document.body.contains(container)) return container;
    container = document.createElement("div");
    container.className = "toast-container";
    container.setAttribute("role", "status");
    container.setAttribute("aria-live", "polite");
    document.body.appendChild(container);
    return container;
  }

  /** @param {HTMLElement} el */
  function dismiss(el) {
    if (!el.parentNode) return;
    el.classList.add("toast-out");
    setTimeout(function () {
      if (el.parentNode) el.parentNode.removeChild(el);
    }, 220);
  }

  /**
   * @param {string} message
   * @param {"info"|"success"|"warn"|"error"} [kind]
   * @returns {HTMLElement}
   */
  function show(message, kind) {
    const c = ensureContainer();
    while (c.children.length >= MAX_VISIBLE) {
      c.removeChild(c.firstChild);
    }
    const el = document.createElement("div");
    el.className = "toast toast-" + (kind || "info");
    const msg = document.createElement("span");
    msg.className = "toast-message";
    msg.textContent = message;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "toast-close";
    btn.setAttribute("aria-label", "Dismiss");
    btn.textContent = "×";
    btn.addEventListener("click", function () { dismiss(el); });
    el.appendChild(msg);
    el.appendChild(btn);
    c.appendChild(el);
    setTimeout(function () { dismiss(el); }, DURATION_MS);
    return el;
  }

  global.StudioToasts = {
    show: show,
    error: /** @param {string} m */ function (m) { return show(m, "error"); },
    warn:  /** @param {string} m */ function (m) { return show(m, "warn"); },
    info:  /** @param {string} m */ function (m) { return show(m, "info"); },
    success: /** @param {string} m */ function (m) { return show(m, "success"); },
    clear: function () { if (container) container.textContent = ""; },
  };
})(window);
