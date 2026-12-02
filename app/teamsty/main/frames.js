// Called for every non-main frame that finishes loading, in the root window
// and in profile views. Phase 0: an empty seam; themes and page plugins are
// injected here in later phases.
function onFrameLoaded(webFrame, { profileId = null } = {}) {
  void webFrame;
  void profileId;
}

module.exports = { onFrameLoaded };
