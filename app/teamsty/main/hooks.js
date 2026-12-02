// The only Teamsty functions upstream files call (from TEAMSTY-HOOK blocks).
// Each one swallows and logs its own errors so a Teamsty bug never breaks
// the upstream flow around the hook. Modules are required lazily: the
// preload and the main process load different halves.
function guard(name, fn) {
  try {
    fn();
  } catch (err) {
    console.error(`[teamsty] ${name} failed:`, err);
  }
}

function teamstyMainInit(context) {
  guard("main init", () => require("./index").init(context));
}

function teamstyPageInit(config) {
  guard("page init", () => require("../page").init(config));
}

function teamstyFrameLoaded(webFrame, options) {
  guard("frame load", () => require("./frames").onFrameLoaded(webFrame, options));
}

// did-frame-finish-load listener for profile views (WebContentsView).
function teamstyFrameFinishLoad(isMainFrame, frameProcessId, frameRoutingId, options) {
  if (isMainFrame) return;
  guard("frame lookup", () => {
    const { webFrameMain } = require("electron");
    const webFrame = webFrameMain.fromId(frameProcessId, frameRoutingId);
    if (webFrame) teamstyFrameLoaded(webFrame, options);
  });
}

module.exports = { teamstyMainInit, teamstyPageInit, teamstyFrameLoaded, teamstyFrameFinishLoad };
