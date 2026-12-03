// teamsty:page:* channels: the only ones Teams pages use. The page side lives
// in the preload's closures, but page script shares that world, so only
// senders on a Teams host are answered (not sign-in or other pages that load
// in the same window).
const { isTeamsHost } = require("../../helpers/teamsHosts");

function fromTeams(event) {
  try {
    const url = event?.senderFrame?.url || event?.sender?.getURL?.();
    return isTeamsHost(new URL(url).hostname);
  } catch {
    return false;
  }
}

function expect(ok, what) {
  if (!ok) throw new TypeError(`Invalid argument: ${what}`);
}

function defaultWindowFor(wc) {
  const { BrowserWindow } = require("electron");
  // Profile views are WebContentsViews; their click comes from the focused window.
  return BrowserWindow.fromWebContents(wc) ?? BrowserWindow.getFocusedWindow();
}

// `splash()` says whether the rabbit replaces the Teams loading logo.
function registerPageIpc({ ipcMain, manager, pages, openWindow, safeMode, splash = () => true, windowFor = defaultWindowFor }) {
  ipcMain.handle("teamsty:page:hello", (event) => {
    if (!fromTeams(event)) return { safeMode: Boolean(safeMode), plugins: [], splash: false };
    pages.add(event.sender);
    return { safeMode: Boolean(safeMode), plugins: manager.pagePlugins(), splash: splash() !== false };
  });

  ipcMain.handle("teamsty:page:call", async (event, pluginId, method, args) => {
    expect(typeof pluginId === "string", "pluginId");
    expect(typeof method === "string", "method");
    expect(Array.isArray(args), "args");
    if (!fromTeams(event)) return { ok: false, code: "not-available" };
    try {
      const value = await manager.call(pluginId, method, args, { profileKey: pages.profileKeyOf(event.sender) });
      return { ok: true, value };
    } catch (err) {
      if (err?.code === "user") return { ok: false, code: "user", message: String(err.message) };
      if (typeof err?.code === "string") return { ok: false, code: err.code };
      throw err;
    }
  });

  ipcMain.on("teamsty:page:error", (event, pluginId) => {
    if (fromTeams(event) && typeof pluginId === "string") manager.reportPageError(pluginId);
  });

  ipcMain.on("teamsty:page:open-window", (event) => {
    if (!fromTeams(event)) return;
    openWindow(windowFor(event.sender) ?? null);
  });
}

module.exports = { registerPageIpc };
