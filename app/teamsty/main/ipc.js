// IPC for the Teamsty window. Every teamsty:* channel only answers app pages
// (see the ipc-sender hook), and each handler checks its own arguments, so a
// bad call fails without touching the theme service.
const path = require("node:path");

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

const PLUGIN_CHANNELS = [
  "teamsty:plugins:list",
  "teamsty:plugins:set-enabled",
  "teamsty:plugins:set-setting",
  "teamsty:plugins:reload-teams",
  "teamsty:general:get",
  "teamsty:general:set-msteams",
  "teamsty:general:set-splash",
  "teamsty:safe-mode:get",
  "teamsty:safe-mode:exit",
  "teamsty:plugins:panel-profiles",
  "teamsty:plugins:panel-call",
  "teamsty:plugins:save-file",
  "teamsty:plugins:copy-text",
  "teamsty:developer:get",
  "teamsty:developer:set-enabled",
  "teamsty:developer:open-folder",
  "teamsty:developer:reload",
  "teamsty:developer:logs",
];

// Shown by the main process (native dialogs), so the window cannot skip them.
const DEVELOPER_WARNING = {
  title: "Ligar o modo desenvolvedor?",
  message: "Plugins externos não são revisados.",
  detail: "Um plugin externo roda com acesso total à sua sessão do Teams e ao seu computador: pode ler suas conversas, enviar mensagens em seu nome, ler e gravar seus arquivos e rodar programas. Só instale plugins de quem você confia.",
};
const nativeWarning = (name) => ({
  title: `Ligar ${name}?`,
  message: "Este plugin tem uma parte nativa.",
  detail: "Além da página do Teams, ele roda código no processo principal do Teamsty, o tempo todo enquanto o app estiver aberto. Ligue só se você confia em quem fez o plugin.",
});

const ROOT_PROFILE_NAME = "Conta principal";
const MAX_COPY = 100_000;
const MAX_SAVE = 1_000_000;

// Plugins tab, plugin panels, general options and safe mode. `general` is
// { get() -> { msteams, splash }, setMsteams(on), setSplash(on) }; `profiles` is upstream's
// ProfilesManager (only list() is used, for names). `confirm({ title, message,
// detail })` resolves true when the user accepts a warning.
function registerPluginIpc({
  ipcMain, manager, pages, safeMode, app, general, getWindow, profiles, dialog, clipboard, writeFile,
  confirm, logs, externalDir, shell, mkdir,
}) {
  const hasPanel = (id) => manager.list().some((p) => p.id === id && p.hasPanel);
  const knownProfile = (key) => key === "default" || pages.liveProfiles().some((p) => p.key === key);
  const profileName = (profileId) => {
    if (profileId == null) return ROOT_PROFILE_NAME;
    const record = (profiles?.list?.() ?? []).find((p) => p?.id === profileId);
    return typeof record?.name === "string" && record.name.trim() ? record.name : ROOT_PROFILE_NAME;
  };

  const handlers = {
    "teamsty:plugins:list": () => manager.list(),
    "teamsty:plugins:set-enabled": async (id, on) => {
      expect(isString(id), "id");
      expect(typeof on === "boolean", "on");
      if (on && manager.isExternal(id) && manager.hasNative(id)) {
        const name = manager.list().find((p) => p.id === id)?.name ?? id;
        if (!(await confirm(nativeWarning(name)))) return { ok: false, code: "canceled" };
      }
      await manager.setEnabled(id, on);
      return { ok: true };
    },
    "teamsty:developer:get": () => ({ enabled: manager.isDeveloperMode(), pluginsDir: externalDir, ignored: manager.ignored() }),
    "teamsty:developer:set-enabled": async (on) => {
      expect(typeof on === "boolean", "on");
      if (on && !(await confirm(DEVELOPER_WARNING))) return { ok: false, code: "canceled" };
      await manager.setDeveloperMode(on);
      return { ok: true };
    },
    "teamsty:developer:open-folder": async () => {
      await mkdir(externalDir);
      await shell.openPath(externalDir);
    },
    "teamsty:developer:reload": () => manager.reload(),
    "teamsty:developer:logs": () => logs.list(),
    "teamsty:plugins:set-setting": (id, key, value) => {
      expect(isString(id), "id");
      expect(isString(key), "key");
      try {
        manager.setSetting(id, key, value);
        return { ok: true };
      } catch (error) {
        if (error?.code === "invalid") return { ok: false, code: "invalid" };
        throw error;
      }
    },
    "teamsty:plugins:reload-teams": () => {
      for (const wc of pages.all()) if (!wc.isDestroyed()) wc.reload();
    },
    "teamsty:general:get": () => general.get(),
    "teamsty:general:set-msteams": (on) => {
      expect(typeof on === "boolean", "on");
      general.setMsteams(on);
    },
    "teamsty:general:set-splash": (on) => {
      expect(typeof on === "boolean", "on");
      general.setSplash(on);
    },
    "teamsty:plugins:panel-profiles": (id) => {
      expect(isString(id), "id");
      if (!hasPanel(id)) return [];
      return pages.liveProfiles().map(({ key, profileId }) => ({ key, name: profileName(profileId) }));
    },
    "teamsty:plugins:panel-call": async (id, profileKey, method, args) => {
      expect(isString(id), "id");
      expect(isString(profileKey), "profileKey");
      expect(isString(method), "method");
      expect(Array.isArray(args), "args");
      if (!hasPanel(id) || !knownProfile(profileKey)) return { ok: false, code: "invalid" };
      try {
        return { ok: true, value: await manager.call(id, method, args, { profileKey, source: "panel" }) };
      } catch (error) {
        if (error?.code === "user") return { ok: false, code: "user", message: String(error.message) };
        if (isString(error?.code)) return { ok: false, code: error.code };
        throw error;
      }
    },
    "teamsty:plugins:save-file": async (defaultName, text) => {
      expect(isString(defaultName) && defaultName.length <= 200, "defaultName");
      expect(typeof text === "string" && text.length <= MAX_SAVE, "text");
      const win = getWindow();
      const result = await dialog.showSaveDialog(win && !win.isDestroyed?.() ? win : undefined, {
        defaultPath: path.basename(defaultName),
        filters: [{ name: "JSON", extensions: ["json"] }],
      });
      if (result.canceled || !result.filePath) return { ok: true, saved: false };
      await writeFile(result.filePath, text);
      return { ok: true, saved: true };
    },
    "teamsty:plugins:copy-text": (text) => {
      expect(typeof text === "string" && text.length <= MAX_COPY, "text");
      clipboard.writeText(text);
    },
    "teamsty:safe-mode:get": () => ({ active: safeMode.active, reason: safeMode.reason }),
    "teamsty:safe-mode:exit": () => {
      safeMode.markHealthy();
      app.relaunch({ args: safeMode.exitArgs() });
      app.exit(0);
    },
  };

  for (const channel of PLUGIN_CHANNELS) {
    ipcMain.handle(channel, (_event, ...args) => handlers[channel](...args));
  }

  manager.on("changed", () => {
    const win = getWindow();
    if (win && !win.isDestroyed()) win.webContents.send("teamsty:plugins:changed");
  });
}

module.exports = { registerIpc, CHANNELS, registerPluginIpc, PLUGIN_CHANNELS };
