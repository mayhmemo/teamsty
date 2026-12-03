// The Teamsty window: one instance, isolated from Node, no navigation away
// from its own page. Closing the Teams window closes it too.
const path = require("node:path");

const { fileURLToPath } = require("node:url");

const UI_DIR = path.join(__dirname, "..", "settings-ui");
const PLUGINS_DIR = path.join(__dirname, "..", "plugins");

// Plugin panels are iframes that may only show files from the plugins folder.
function isPluginFile(url) {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "file:") return false;
    const rel = path.relative(PLUGINS_DIR, fileURLToPath(parsed));
    return rel !== "" && !rel.startsWith("..") && !path.isAbsolute(rel);
  } catch {
    return false;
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
      if (!details.isMainFrame && !isPluginFile(details.url)) details.preventDefault();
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
