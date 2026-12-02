// Called for every frame that finishes loading, in the root window and in
// profile views (main frames included). Themes are applied here.
function onFrameLoaded(webFrame, { isMainFrame = false, profileId = null } = {}) {
  void profileId;
  return require("./themes").getInjector().attachFrame(webFrame, { isMainFrame });
}

module.exports = { onFrameLoaded };
