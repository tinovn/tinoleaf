// Runs synchronously in <head> before first paint so a saved theme never flashes.
// Defaults to dark when the visitor has not picked a theme yet.
(function () {
  try {
    var stored = window.localStorage.getItem("tinoleaf:theme");
    var theme = stored === "light" || stored === "dark" ? stored : "dark";
    document.documentElement.dataset.theme = theme;
  } catch (_e) {
    document.documentElement.dataset.theme = "dark";
  }
})();
