// IPC for the Teamsty window. Every teamsty:* channel only answers app pages
// (see the ipc-sender hook), and each handler checks its own arguments, so a
// bad call fails without touching the theme service.

const CHANNELS = [
  "teamsty:themes:list",
  "teamsty:themes:set-enabled",
  "teamsty:themes:move",
  "teamsty:themes:add-url",
  "teamsty:themes:refresh-url",
  "teamsty:themes:remove-url",
  "teamsty:themes:import-file",
  "teamsty:themes:open-folder",
  "teamsty:quickcss:get",
  "teamsty:quickcss:set",
  "teamsty:about",
];

function expect(ok, what) {
  if (!ok) throw new TypeError(`Invalid argument: ${what}`);
}

const isString = (v) => typeof v === "string";
const isUrlId = (v) => isString(v) && /^url:[0-9a-f]{12}$/.test(v);

// Known failures (a code from the service) come back as data the UI can show.
// Anything else (usually file system errors, whose messages carry user paths)
// is logged by name only and reported as "io".
const KNOWN_CODES = new Set(["invalid-url", "http-error", "too-large", "not-css", "network", "timeout"]);

async function outcome(run) {
  try {
    await run();
    return { ok: true };
  } catch (error) {
    if (KNOWN_CODES.has(error?.code)) return { ok: false, code: error.code };
    console.error(`[teamsty] Theme operation failed (${error?.name ?? typeof error}${isString(error?.code) ? ` ${error.code}` : ""})`);
    return { ok: false, code: "io" };
  }
}

function registerIpc({ ipcMain, service, about, shell, dialog, getWindow }) {
  const handlers = {
    "teamsty:themes:list": () => service.list(),
    "teamsty:themes:set-enabled": (id, on) => {
      expect(isString(id), "id");
      expect(typeof on === "boolean", "on");
      service.setEnabled(id, on);
    },
    "teamsty:themes:move": (id, toIndex) => {
      expect(isString(id), "id");
      expect(Number.isInteger(toIndex) && toIndex >= 0, "toIndex");
      service.move(id, toIndex);
    },
    "teamsty:themes:add-url": (url) => {
      expect(isString(url), "url");
      return outcome(() => service.addUrl(url));
    },
    "teamsty:themes:refresh-url": (id) => {
      expect(isUrlId(id), "id");
      return outcome(() => service.refreshUrl(id));
    },
    "teamsty:themes:remove-url": (id) => {
      expect(isUrlId(id), "id");
      service.removeUrl(id);
    },
    "teamsty:themes:import-file": async () => {
      const { canceled, filePaths } = await dialog.showOpenDialog(getWindow() ?? undefined, {
        title: "Importar tema",
        properties: ["openFile"],
        filters: [{ name: "CSS", extensions: ["css"] }],
      });
      if (canceled || !filePaths?.length) return { ok: false, code: "canceled" };
      return outcome(() => service.importFile(filePaths[0]));
    },
    "teamsty:themes:open-folder": () => shell.openPath(service.paths().themesDir).then(() => undefined),
    "teamsty:quickcss:get": () => service.getQuickCss(),
    "teamsty:quickcss:set": (text) => {
      expect(isString(text), "text");
      return outcome(() => service.setQuickCss(text));
    },
    "teamsty:about": () => about(),
  };

  for (const channel of CHANNELS) {
    ipcMain.handle(channel, (_event, ...args) => handlers[channel](...args));
  }

  service.on("changed", () => {
    const win = getWindow();
    if (win && !win.isDestroyed()) win.webContents.send("teamsty:themes:changed");
  });
}

module.exports = { registerIpc, CHANNELS };
