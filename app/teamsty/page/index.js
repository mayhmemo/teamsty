// Teamsty page-side entry, run by the Teams window preload once config is
// available. Phase 0: an empty seam; page plugins load here in later phases.
// Nothing is ever attached to window: contextIsolation is off, so the page
// would see it.
function init(config) {
  void config;
}

module.exports = { init };
