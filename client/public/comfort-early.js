// Works out the look of the page from saved comfort settings and the device's own preferences.
// Runs before the first paint so nothing flashes, and again whenever a setting or the window changes.
(function () {
  var root = document.documentElement;
  function prefers(query) { return window.matchMedia(query).matches; }
  window.applyComfort = function (settings) {
    for (var key in settings) root.dataset[key] = settings[key];
    var theme = root.dataset.theme || 'auto';
    root.dataset.scheme = theme !== 'auto' ? theme : prefers('(prefers-contrast: more)') ? 'contrast' : prefers('(prefers-color-scheme: dark)') ? 'dark' : 'light';
    // Measured in letters, not pixels: bigger text gets the roomier phone layout sooner.
    var width = window.innerWidth / parseFloat(getComputedStyle(root).fontSize);
    root.dataset.size = width >= 62 ? 'wide' : width >= 40 ? 'mid' : 'narrow';
  };
  var saved = {};
  try { saved = JSON.parse(localStorage.getItem('medibridge-comfort') || '{}'); } catch (e) { /* Nothing saved yet. */ }
  window.applyComfort(saved);
  function again() { window.applyComfort({}); }
  window.addEventListener('resize', again);
  document.addEventListener('DOMContentLoaded', again);
  window.addEventListener('load', again);
  ['(prefers-contrast: more)', '(prefers-color-scheme: dark)'].forEach(function (q) { window.matchMedia(q).addEventListener('change', again); });
})();
