// teamsty:page:* channels: the only ones Teams pages use. The page side lives
// in the preload's closures, so page scripts never reach these directly.
function expect(ok, what) {
  if (!ok) throw new TypeError(`Invalid argument: ${what}`);
}

function defaultWindowFor(wc) {
  const { BrowserWindow } = require("electron");
  // Profile views are WebContentsViews; their click comes from the focused window.
  return BrowserWindow.fromWebContents(wc) ?? BrowserWindow.getFocusedWindow();
}

function registerPageIpc({ ipcMain, manager, pages, openWindow, safeMode, windowFor = defaultWindowFor }) {
  ipcMain.handle("teamsty:page:hello", (event) => {
    pages.add(event.sender);
    return { safeMode: Boolean(safeMode), plugins: manager.pagePlugins() };
  });

  ipcMain.handle("teamsty:page:call", async (event, pluginId, method, args) => {
    expect(typeof pluginId === "string", "pluginId");
    expect(typeof method === "string", "method");
    expect(Array.isArray(args), "args");
    try {
      const value = await manager.call(pluginId, method, args, { profileKey: pages.profileKeyOf(event.sender) });
      return { ok: true, value };
    } catch (err) {
      if (typeof err?.code === "string") return { ok: false, code: err.code };
      throw err;
    }
  });

  ipcMain.on("teamsty:page:error", (_event, pluginId) => {
    if (typeof pluginId === "string") manager.reportPageError(pluginId);
  });

  ipcMain.on("teamsty:page:open-window", (event) => {
    openWindow(windowFor(event.sender) ?? null);
  });
}

module.exports = { registerPageIpc };
