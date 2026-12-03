// Official plugins: discovers them, keeps which are on and their settings,
// starts and stops their native parts, and routes calls from Teams pages.
// A failing plugin is marked with an error; it never takes Teams or the other
// plugins down. Logs carry only error names (no paths or messages).
const EventEmitter = require("node:events");
const fs = require("node:fs");
const path = require("node:path");
const { panelUrl } = require("../pluginScheme");
const { readManifest, settingsDefaults, isValidSetting } = require("./manifest");
const { createJsonStorage, createSecrets, pluginPaths } = require("./storage");
const { createNativeContext } = require("./nativeContext");

const START_TIMEOUT_MS = 5000;
const START_FAILED = "Falhou ao iniciar";
const PAGE_FAILED = "Falhou na página";

function fail(code, message) {
  return Object.assign(new Error(message), { code });
}

function withTimeout(value, ms) {
  let timer;
  return Promise.race([
    Promise.resolve(value),
    new Promise((_, reject) => {
      timer = setTimeout(() => reject(fail("timeout", "Plugin took too long")), ms);
    }),
  ]).finally(() => clearTimeout(timer));
}

function discover(pluginsDir) {
  let entries;
  try {
    entries = fs.readdirSync(pluginsDir, { withFileTypes: true });
  } catch {
    return new Map();
  }
  return new Map(
    entries
      .filter((e) => e.isDirectory())
      .map((e) => [e.name, readManifest(path.join(pluginsDir, e.name))]),
  );
}

function createPluginManager({
  store,
  pluginsDir,
  dataDir,
  fetch,
  safeStorage,
  pages,
  logs = null,
  safeMode = false,
  requireFn = require,
  startTimeoutMs = START_TIMEOUT_MS,
}) {
  const events = new EventEmitter();
  const plugins = discover(pluginsDir); // id -> readManifest result
  const running = new Map(); // id -> { mod, native }
  const nativeErrors = new Map();
  const pageErrors = new Map();
  const chains = new Map(); // id -> promise of the last start/stop

  // Starts and stops of one plugin run one after the other, and each brings
  // the native part in line with the saved switch at that moment. Fast
  // on/off clicks end in the last state, never with a stray instance.
  function serial(id, fn) {
    const next = (chains.get(id) ?? Promise.resolve()).then(fn, fn);
    chains.set(id, next.catch(() => {}));
    return next;
  }

  const sync = (id) => serial(id, () => (isEnabled(id) ? startNative(id) : stopNative(id)));

  const state = () => ({ enabled: [], settings: {}, ...store.get("plugins", {}) });
  const save = (next) => store.set("plugins", next);
  const manifestOf = (id) => (plugins.get(id)?.ok ? plugins.get(id).manifest : null);
  const isEnabled = (id) => state().enabled.includes(id);

  function values(id) {
    const manifest = manifestOf(id);
    if (!manifest) return {};
    const stored = state().settings[id] ?? {};
    const result = settingsDefaults(manifest.settings);
    for (const [key, value] of Object.entries(stored)) {
      if (isValidSetting(manifest.settings, key, value)) result[key] = value;
    }
    return result;
  }

  function logFailure(id, what, err) {
    console.error(`[teamsty] Plugin ${id} ${what} failed (${err?.name ?? typeof err}${typeof err?.code === "string" ? ` ${err.code}` : ""})`);
  }

  async function startNative(id) {
    const manifest = manifestOf(id);
    nativeErrors.delete(id);
    if (!manifest?.native || safeMode || running.has(id)) return;
    let native = null;
    try {
      const mod = requireFn(manifest.native);
      native = createNativeContext({
        manifest,
        paths: pluginPaths(dataDir, id),
        values: values(id),
        fetch,
        safeStorage,
        pages,
        logs,
      });
      await withTimeout(mod?.start?.(native.ctx), startTimeoutMs);
      running.set(id, { mod, native });
    } catch (err) {
      native?.dispose();
      nativeErrors.set(id, START_FAILED);
      logFailure(id, "start", err);
    }
  }

  async function stopNative(id) {
    const entry = running.get(id);
    if (!entry) return;
    running.delete(id);
    try {
      await withTimeout(entry.mod?.stop?.(), startTimeoutMs);
    } catch (err) {
      logFailure(id, "stop", err);
    } finally {
      entry.native.dispose();
    }
  }

  function pagePlugins() {
    if (safeMode) return [];
    return state()
      .enabled.map(manifestOf)
      .filter((m) => m && !nativeErrors.has(m.id) && (m.page || m.styles.length))
      .map((m) => ({
        id: m.id,
        dir: m.dir,
        page: m.page,
        styles: m.styles.map((file) => {
          try {
            return fs.readFileSync(file, "utf8");
          } catch {
            return "";
          }
        }),
        assetsDirs: m.assets,
        frames: m.frames,
        values: values(m.id),
      }));
  }

  function notify() {
    pages.broadcast("teamsty:page:plugins", pagePlugins());
    events.emit("changed");
  }

  return {
    list() {
      const enabled = new Set(state().enabled);
      return [...plugins.entries()]
        .map(([id, result]) => {
          const m = result.ok ? result.manifest : null;
          return {
            id,
            name: m?.name ?? id,
            description: m?.description ?? "",
            version: m?.version ?? "",
            authors: m?.authors ?? [],
            official: true,
            valid: result.ok,
            enabled: enabled.has(id),
            error: result.ok ? (nativeErrors.get(id) ?? pageErrors.get(id) ?? null) : result.error,
            settings: m?.settings ?? {},
            values: values(id),
            requiresReload: m?.requiresReload ?? false,
            hasPage: Boolean(m?.page),
            hasNative: Boolean(m?.native),
            hasPanel: Boolean(m?.panel),
            panelUrl: m?.panel ? panelUrl(id, m.dir, m.panel) : null,
          };
        })
        .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
    },

    async setEnabled(id, on) {
      if (!manifestOf(id)) throw fail("invalid", "Unknown or invalid plugin");
      const current = state();
      const enabled = current.enabled.filter((e) => e !== id);
      if (on) enabled.push(id);
      save({ ...current, enabled });
      pageErrors.delete(id);
      if (!on) nativeErrors.delete(id);
      await sync(id);
      notify();
    },

    setSetting(id, key, value) {
      const manifest = manifestOf(id);
      if (!manifest || !isValidSetting(manifest.settings, key, value)) throw fail("invalid", "Invalid setting");
      const current = state();
      save({ ...current, settings: { ...current.settings, [id]: { ...(current.settings[id] ?? {}), [key]: value } } });
      running.get(id)?.native.settingsChanged(values(id));
      notify();
    },

    pagePlugins,

    // Folder the teamsty-plugin:// scheme may serve for this plugin's panel.
    panelDir(id) {
      const manifest = manifestOf(id);
      return manifest?.panel && isEnabled(id) && !safeMode ? manifest.dir : null;
    },

    // `source` is "page" (a Teams page) or "panel" (the plugin's panel in the Teamsty window).
    async call(id, method, args, { profileKey, source = "page" }) {
      const entry = isEnabled(id) ? running.get(id) : null;
      const fn = entry?.native.exposed.get(method);
      if (!fn) throw fail("not-available", "Plugin method not available");
      const paths = pluginPaths(dataDir, id).profile(profileKey);
      const call = {
        caller: { profileId: profileKey, source },
        profileStorage: createJsonStorage(paths.storage),
        profileSecrets: createSecrets(paths.secrets, safeStorage),
      };
      try {
        return await fn(call, ...(Array.isArray(args) ? args : []));
      } catch (err) {
        logFailure(id, `method ${method}`, err);
        // The only errors whose text reaches the user: the plugin wrote it for them.
        if (err?.code === "user" && typeof err.message === "string") throw fail("user", err.message);
        throw fail("plugin-error", "Plugin method failed");
      }
    },

    reportPageError(id) {
      if (!manifestOf(id) || !isEnabled(id)) return;
      pageErrors.set(id, PAGE_FAILED);
      events.emit("changed");
    },

    async startAll() {
      for (const id of state().enabled) await sync(id);
    },

    async stopAll() {
      for (const id of [...running.keys()]) await serial(id, () => stopNative(id));
    },

    on: (name, fn) => events.on(name, fn),
  };
}

module.exports = { createPluginManager };
