// Runs before the page paints, so the saved theme shows with no flash. Kept as a file (not inline)
// so the Content-Security-Policy can stay strict.
(function () {
  try {
    var saved = localStorage.getItem("vt_theme");
    if (saved === "teal" || saved === "navy") document.documentElement.dataset.theme = saved;
  } catch (e) {}
})();
