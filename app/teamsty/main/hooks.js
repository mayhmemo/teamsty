// The only Teamsty functions upstream files call (from TEAMSTY-HOOK blocks).
// Each one swallows and logs its own errors so a Teamsty bug never breaks
// the upstream flow around the hook. Modules are required lazily: the
// preload and the main process load different halves.
// Only the error's name and code are logged: messages and stacks can carry
// user paths (AGENTS.md).
function describe(err) {
  const code = typeof err?.code === "string" ? ` ${err.code}` : "";
  return `${err?.name ?? typeof err}${code}`;
}

function guard(name, fn) {
  try {
    fn();
  } catch (err) {
    console.error(`[teamsty] ${name} failed (${describe(err)})`);
  }
}

function teamstyMainInit(context) {
  guard("main init", () => require("./index").init(context));
}

function teamstyPageInit(config) {
  guard("page init", () => require("../page").init(config));
}

function teamstyFrameLoaded(webFrame, options) {
  guard("frame load", () => {
    const result = require("./frames").onFrameLoaded(webFrame, options);
    result?.catch?.((err) => console.error(`[teamsty] frame load failed (${describe(err)})`));
  });
}

// did-frame-finish-load listener (root window and profile views), for main
// frames and subframes alike.
function teamstyFrameFinishLoad(isMainFrame, frameProcessId, frameRoutingId, options, { fromId } = {}) {
  guard("frame lookup", () => {
    const lookup = fromId ?? ((pid, rid) => require("electron").webFrameMain.fromId(pid, rid));
    const webFrame = lookup(frameProcessId, frameRoutingId);
    if (webFrame) teamstyFrameLoaded(webFrame, { ...options, isMainFrame });
  });
}

// Profile view creation (profiles hook): remembers which profile a Teams page
// belongs to before the page loads.
function teamstyProfileView(webContentsId, profileId) {
  guard("profile view", () => require("./pages").getPageRegistry().rememberProfile(webContentsId, profileId));
}

function teamstyProfileDescendant(webContents, profileId) {
  guard("profile descendant", () => require("./pages").getPageRegistry().rememberDescendant(webContents, profileId));
}

// Before app ready: the teamsty-plugin:// scheme plugin panels load from.
function teamstyRegisterSchemes(protocol) {
  guard("register schemes", () => require("./pluginScheme").registerPrivileged(protocol));
}

// "Teamsty…" menu item.
function teamstyOpenWindow(parentWindow) {
  guard("open window", () => require("./window").openTeamstyWindow(parentWindow));
}

module.exports = { teamstyRegisterSchemes, teamstyMainInit, teamstyPageInit, teamstyFrameLoaded, teamstyFrameFinishLoad, teamstyOpenWindow, teamstyProfileView, teamstyProfileDescendant };
