// Runs synchronously in <head> before first paint so a saved dark theme never flashes light.
(function () {
  try {
    var stored = window.localStorage.getItem("tinoleaf:theme");
    var theme =
      stored === "dark" || stored === "light"
        ? stored
        : window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches
          ? "dark"
          : "light";
    document.documentElement.dataset.theme = theme;
  } catch (_e) {
    // Storage blocked: keep the server default.
  }
})();
