// Applies saved comfort settings before the first paint, so the page never flashes in the wrong colours.
(function () {
  try {
    var saved = JSON.parse(localStorage.getItem('medibridge-comfort') || '{}');
    for (var key in saved) document.documentElement.dataset[key] = saved[key];
  } catch (e) { /* Nothing saved yet. */ }
})();
