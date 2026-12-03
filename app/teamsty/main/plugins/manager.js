// Official plugins: discovers them, keeps which are on and their settings,
// starts and stops their native parts, and routes calls from Teams pages.
// A failing plugin is marked with an error; it never takes Teams or the other
// plugins down. Logs carry only error names (no paths or messages).
const EventEmitter = require("node:events");
const fs = require("node:fs");
const path = require("node:path");
const { panelUrl } = require("../pluginScheme");
const { settingsDefaults, isValidSetting } = require("./manifest");
const { discoverPlugins } = require("./discovery");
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

// Drops every module loaded from inside `dir`, so the next require reads the
// files again (plugin turned on again, or "Recarregar plugins").
function clearRequireIn(dir) {
  for (const key of Object.keys(require.cache)) {
    if (key === dir || key.startsWith(dir + path.sep)) delete require.cache[key];
  }
}

function createPluginManager({
  store,
  pluginsDir,
  externalDir = null,
  dataDir,
  fetch,
  safeStorage,
  pages,
  logs = null,
  safeMode = false,
  requireFn = require,
  clearRequire = clearRequireIn,
  startTimeoutMs = START_TIMEOUT_MS,
}) {
  const events = new EventEmitter();
  const isDeveloperMode = () => store.get("developer", {})?.enabled === true;
  let found = null; // { plugins: id -> { source, result }, ignored }
  const rediscover = () => {
    found = discoverPlugins({ officialDir: pluginsDir, externalDir: isDeveloperMode() ? externalDir : null });
  };
  rediscover();
  // Enabled ids whose folder is gone are dropped, so another plugin installed
  // later under the same id starts turned off.
  function forgetMissing() {
    const current = store.get("plugins", {});
    if (!Array.isArray(current?.enabled)) return;
    const kept = current.enabled.filter((id) => found.plugins.has(id));
    if (kept.length !== current.enabled.length) store.set("plugins", { ...current, enabled: kept });
  }
  forgetMissing();
  const revisions = new Map(); // id -> number, bumped by reload()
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
  const manifestOf = (id) => (found.plugins.get(id)?.result.ok ? found.plugins.get(id).result.manifest : null);
  const isExternal = (id) => found.plugins.get(id)?.source === "external";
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

  function logFailure(id, what, err, text) {
    if (text) logs?.add("error", id, [`${text} (${err?.name ?? typeof err})`]);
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
      running.set(id, { mod, native, dir: manifest.dir });
    } catch (err) {
      native?.dispose();
      clearRequire(manifest.dir);
      nativeErrors.set(id, START_FAILED);
      logFailure(id, "start", err, START_FAILED);
    }
  }

  async function stopNative(id) {
    const entry = running.get(id);
    if (!entry) return;
    running.delete(id);
    try {
      await withTimeout(entry.mod?.stop?.(), startTimeoutMs);
    } catch (err) {
      logFailure(id, "stop", err, "Falhou ao parar");
    } finally {
      entry.native.dispose();
      clearRequire(entry.dir);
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
        revision: revisions.get(m.id) ?? 0,
      }));
  }

  function notify() {
    pages.broadcast("teamsty:page:plugins", pagePlugins());
    events.emit("changed");
  }

  return {
    list() {
      const enabled = new Set(state().enabled);
      return [...found.plugins.entries()]
        .map(([id, { source, result }]) => {
          const m = result.ok ? result.manifest : null;
          return {
            id,
            name: m?.name ?? id,
            description: m?.description ?? "",
            version: m?.version ?? "",
            authors: m?.authors ?? [],
            source,
            official: source === "official",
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
        logFailure(id, `method ${method}`, err, `Falhou em ${method}`);
        // The only errors whose text reaches the user: the plugin wrote it for them.
        if (err?.code === "user" && typeof err.message === "string") throw fail("user", err.message);
        throw fail("plugin-error", "Plugin method failed");
      }
    },

    reportPageError(id) {
      if (!manifestOf(id) || !isEnabled(id)) return;
      pageErrors.set(id, PAGE_FAILED);
      logs?.add("error", id, [PAGE_FAILED]);
      events.emit("changed");
    },

    isDeveloperMode,
    isExternal,
    hasNative: (id) => Boolean(manifestOf(id)?.native),
    ignored: () => (isDeveloperMode() ? found.ignored.map((i) => ({ ...i })) : []),

    // Turning it off stops every external plugin and takes it off the enabled
    // list, so turning it on again never brings one back by itself.
    // The switch and the folder list change first, so nothing external can
    // be turned on while the old ones stop. Either way only official ids stay
    // enabled: a stale external id never comes back on by itself.
    async setDeveloperMode(on) {
      const externals = [...found.plugins.keys()].filter(isExternal);
      store.set("developer", { enabled: Boolean(on) });
      rediscover();
      const current = state();
      save({ ...current, enabled: current.enabled.filter((id) => found.plugins.get(id)?.source === "official") });
      for (const id of new Set([...externals, ...running.keys()])) {
        if (found.plugins.get(id)?.source === "official") continue;
        nativeErrors.delete(id);
        pageErrors.delete(id);
        await serial(id, () => stopNative(id));
      }
      notify();
    },

    // "Recarregar plugins": stops the native parts, forgets loaded code, reads
    // the folders again and starts what is enabled. Pages restart the page
    // parts because every revision changes.
    async reload() {
      for (const id of [...running.keys()]) await serial(id, () => stopNative(id));
      for (const { result } of found.plugins.values()) if (result.ok) clearRequire(result.manifest.dir);
      rediscover();
      forgetMissing();
      nativeErrors.clear();
      pageErrors.clear();
      for (const id of found.plugins.keys()) revisions.set(id, (revisions.get(id) ?? 0) + 1);
      for (const id of state().enabled) await sync(id);
      notify();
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
