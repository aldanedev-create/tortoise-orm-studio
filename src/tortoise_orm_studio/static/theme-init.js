// @ts-check
/**
 * First-paint theme. Synchronous by design: it runs in <head> *before* the
 * body is painted, so the user never sees a flash of the wrong theme. Keep it
 * tiny, dependency-free and free of any work other than reading one storage
 * key and setting one attribute.
 *
 * A separate file (not an inline <script>) because the CSP is
 * `script-src 'self'` — inline script would be blocked.
 *
 * This file deliberately does not use StudioTheme: theme.js is deferred and
 * has not run yet at this point.
 */
(function (/** @type {any} */ g) {
  "use strict";

  var KEY = "studio.theme.v1";
  /** @type {string} */
  var choice = "system";
  try {
    var raw = g.localStorage.getItem(KEY);
    if (raw === "light" || raw === "dark" || raw === "system") choice = raw;
  } catch (e) {
    // localStorage can throw (private mode, disabled storage): use the system.
  }

  var root = g.document.documentElement;
  if (choice === "light" || choice === "dark") {
    root.setAttribute("data-theme", choice);
  } else {
    root.removeAttribute("data-theme");
  }
})(window);
