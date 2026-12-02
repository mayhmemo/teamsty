// Teamsty main-process entry, called once from app/index.js (main-init hook).
function init({ app, ipcMain, config } = {}) {
  void config;
  const { default: Store } = require("electron-store");
  const { net, shell, dialog } = require("electron");
  const userData = app.getPath("userData");
  const service = require("./themes").initThemeService({
    store: new Store({ name: "teamsty" }),
    userData,
    configPath: userData,
    fetch: (url, options) => net.fetch(url, options),
  });
  require("./ipc").registerIpc({
    ipcMain,
    service,
    about: () => require("./buildInfo").getAbout({ appVersion: app.getVersion() }),
    shell,
    dialog,
    getWindow: () => require("./window").getTeamstyWindow(),
  });
}

module.exports = { init };
