// Teamsty main-process entry, called once from app/index.js (main-init hook).
function init({ app, ipcMain, config } = {}) {
  void ipcMain;
  void config;
  const { default: Store } = require("electron-store");
  const { net } = require("electron");
  const userData = app.getPath("userData");
  require("./themes").initThemeService({
    store: new Store({ name: "teamsty" }),
    userData,
    configPath: userData,
    fetch: (url, options) => net.fetch(url, options),
  });
}

module.exports = { init };
