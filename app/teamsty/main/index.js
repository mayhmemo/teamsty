// Teamsty main-process entry, called once from app/index.js (main-init hook).
const path = require("node:path");

let services = null;

function init({ app, ipcMain, config, profiles } = {}) {
  void config;
  const { default: Store } = require("electron-store");
  const { net, shell, dialog, safeStorage, clipboard, protocol } = require("electron");
  const { createSafeMode } = require("./safeMode");
  const { createPluginManager } = require("./plugins/manager");
  const { getPageRegistry } = require("./pages");

  const userData = app.getPath("userData");
  const store = new Store({ name: "teamsty" });
  const fetch = (url, options) => net.fetch(url, options);
  const safeMode = createSafeMode({ argv: process.argv, file: path.join(userData, "teamsty-startup.json") });
  if (safeMode.active) console.warn(`[teamsty] Safe mode (${safeMode.reason}): plugins and themes are off.`);

  const themes = require("./themes").initThemeService({
    store,
    userData,
    configPath: userData,
    fetch,
    disabled: safeMode.active,
  });
  const pages = getPageRegistry();
  const logs = require("./logBuffer").createLogBuffer();
  const externalDir = path.join(userData, "plugins");
  const manager = createPluginManager({
    store,
    pluginsDir: path.join(__dirname, "..", "plugins"),
    externalDir,
    logs,
    dataDir: path.join(userData, "teamsty-plugins"),
    fetch,
    safeStorage,
    pages,
    safeMode: safeMode.active,
  });
  services = { store, safeMode, themes, pages, manager };

  const { SCHEME, createSchemeHandler } = require("./pluginScheme");
  protocol.handle(SCHEME, createSchemeHandler({ panelDir: (id) => manager.panelDir(id) }));

  require("./ipc").registerIpc({
    ipcMain,
    service: themes,
    about: () => require("./buildInfo").getAbout({ appVersion: app.getVersion() }),
    shell,
    dialog,
    getWindow: () => require("./window").getTeamstyWindow(),
  });
  const protocols = require("./protocols");
  const splash = require("./splashSetting");
  require("./ipc").registerPluginIpc({
    ipcMain,
    manager,
    pages,
    safeMode,
    app,
    general: {
      get: () => ({ msteams: protocols.readMsteamsSetting({ store }), splash: splash.readSplashSetting({ store }) }),
      setMsteams: (on) => protocols.setMsteamsEnabled(on, { store }),
      setSplash: (on) => splash.setSplashEnabled(on, { store }),
    },
    getWindow: () => require("./window").getTeamstyWindow(),
    profiles,
    dialog,
    clipboard,
    writeFile: require("./files").writePrivate,
    confirm: async ({ title, message, detail }) => {
      const win = require("./window").getTeamstyWindow();
      const options = { type: "warning", title, message, detail, buttons: ["Cancelar", "Ligar"], defaultId: 0, cancelId: 0, noLink: true };
      const { response } = win && !win.isDestroyed() ? await dialog.showMessageBox(win, options) : await dialog.showMessageBox(options);
      return response === 1;
    },
    logs,
    externalDir,
    shell,
    mkdir: (dir) => require("node:fs").promises.mkdir(dir, { recursive: true }),
  });
  require("./pageIpc").registerPageIpc({
    ipcMain,
    manager,
    pages,
    openWindow: (parent) => require("./window").openTeamstyWindow(parent),
    safeMode: safeMode.active,
    splash: () => splash.readSplashSetting({ store }),
  });

  manager.startAll().catch((err) => console.error(`[teamsty] Plugin start failed (${err?.name})`));
  app.on("render-process-gone", (_event, _wc, details) => {
    if (details?.reason !== "clean-exit") safeMode.markCrashed();
  });
  app.on("will-quit", () => {
    manager.stopAll().catch(() => {});
    safeMode.markHealthy();
  });
}

function getServices() {
  return services;
}

module.exports = { init, getServices };
