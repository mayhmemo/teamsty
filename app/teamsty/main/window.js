// The Teamsty window: one instance, isolated from Node, no navigation away
// from its own page. Closing the Teams window closes it too.
const path = require("node:path");

const { SCHEME } = require("./pluginScheme");

const UI_DIR = path.join(__dirname, "..", "settings-ui");

// Plugin panels are iframes that may only show teamsty-plugin:// pages (the
// scheme handler decides which files exist).
function isPluginPanel(url) {
  try {
    return new URL(url).protocol === `${SCHEME}:`;
  } catch {
    return false;
  }
}

function hostOf(url) {
  try {
    return new URL(url).hostname;
  } catch {
    return null;
  }
}

function isHttps(url) {
  try {
    return new URL(url).protocol === "https:";
  } catch {
    return false;
  }
}

function createWindowManager({ BrowserWindow, shell }) {
  let win = null;

  function openExternal(url) {
    if (isHttps(url)) shell.openExternal(url);
  }

  function open(parent) {
    if (win && !win.isDestroyed()) {
      if (win.isMinimized()) win.restore();
      win.focus();
      return win;
    }
    const current = new BrowserWindow({
      width: 860,
      height: 640,
      minWidth: 560,
      minHeight: 420,
      resizable: true,
      autoHideMenuBar: true,
      title: "Teamsty",
      show: true,
      webPreferences: {
        contextIsolation: true,
        sandbox: true,
        nodeIntegration: false,
        preload: path.join(UI_DIR, "preload.js"),
      },
    });
    win = current;

    current.webContents.setWindowOpenHandler(({ url }) => {
      openExternal(url);
      return { action: "deny" };
    });
    current.webContents.on("will-navigate", (event, url) => {
      event.preventDefault();
      openExternal(url);
    });
    current.webContents.on("will-frame-navigate", (details) => {
      if (details.isMainFrame) return;
      // A panel may move between its own pages, never to another plugin's
      // (the window's relay stays bound to the plugin that was opened).
      const from = details.frame?.url;
      const sameOrNew = !isPluginPanel(from) || hostOf(from) === hostOf(details.url);
      if (!isPluginPanel(details.url) || !sameOrNew) details.preventDefault();
    });

    const closeWithParent = () => {
      if (!current.isDestroyed()) current.close();
    };
    parent?.once?.("closed", closeWithParent);
    current.on("closed", () => {
      parent?.removeListener?.("closed", closeWithParent);
      if (win === current) win = null;
    });

    current.removeMenu?.();
    current.loadFile(path.join(UI_DIR, "index.html"));
    return current;
  }

  return { open, get: () => (win && !win.isDestroyed() ? win : null) };
}

let manager = null;

function defaultManager() {
  if (!manager) {
    const { BrowserWindow, shell } = require("electron");
    manager = createWindowManager({ BrowserWindow, shell });
  }
  return manager;
}

module.exports = {
  createWindowManager,
  openTeamstyWindow: (parent) => defaultManager().open(parent),
  getTeamstyWindow: () => manager?.get() ?? null,
};
