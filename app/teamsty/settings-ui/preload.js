// Bridge for the Teamsty window. Sandboxed: only contextBridge/ipcRenderer.
const { contextBridge, ipcRenderer } = require("electron");

const invoke = (channel) => (...args) => ipcRenderer.invoke(channel, ...args);

contextBridge.exposeInMainWorld("teamsty", {
  themes: {
    list: invoke("teamsty:themes:list"),
    setEnabled: invoke("teamsty:themes:set-enabled"),
    move: invoke("teamsty:themes:move"),
    addUrl: invoke("teamsty:themes:add-url"),
    refreshUrl: invoke("teamsty:themes:refresh-url"),
    removeUrl: invoke("teamsty:themes:remove-url"),
    importFile: invoke("teamsty:themes:import-file"),
    openFolder: invoke("teamsty:themes:open-folder"),
    onChanged(fn) {
      const listener = () => fn();
      ipcRenderer.on("teamsty:themes:changed", listener);
      return () => ipcRenderer.removeListener("teamsty:themes:changed", listener);
    },
  },
  quickCss: {
    get: invoke("teamsty:quickcss:get"),
    set: invoke("teamsty:quickcss:set"),
  },
  about: invoke("teamsty:about"),
  plugins: {
    list: invoke("teamsty:plugins:list"),
    setEnabled: invoke("teamsty:plugins:set-enabled"),
    setSetting: invoke("teamsty:plugins:set-setting"),
    reloadTeams: invoke("teamsty:plugins:reload-teams"),
    panelProfiles: invoke("teamsty:plugins:panel-profiles"),
    panelCall: invoke("teamsty:plugins:panel-call"),
    saveFile: invoke("teamsty:plugins:save-file"),
    copyText: invoke("teamsty:plugins:copy-text"),
    onChanged(fn) {
      const listener = () => fn();
      ipcRenderer.on("teamsty:plugins:changed", listener);
      return () => ipcRenderer.removeListener("teamsty:plugins:changed", listener);
    },
  },
  developer: {
    get: invoke("teamsty:developer:get"),
    setEnabled: invoke("teamsty:developer:set-enabled"),
    openFolder: invoke("teamsty:developer:open-folder"),
    reload: invoke("teamsty:developer:reload"),
    logs: invoke("teamsty:developer:logs"),
  },
  general: {
    get: invoke("teamsty:general:get"),
    setMsteams: invoke("teamsty:general:set-msteams"),
    setSplash: invoke("teamsty:general:set-splash"),
  },
  safeMode: {
    get: invoke("teamsty:safe-mode:get"),
    exit: invoke("teamsty:safe-mode:exit"),
  },
});
