/* Set the theme before first paint to avoid a flash. No inline scripts (CSP). */
(function () {
  "use strict";
  var choice = "system";
  try { choice = localStorage.getItem("docs.theme.v1") || "system"; } catch (e) {}
  var dark = choice === "dark" || (choice === "system" &&
    window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches);
  if (dark) document.documentElement.setAttribute("data-theme", "dark");
})();
