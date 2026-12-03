"use strict";
// Runs the page part of each enabled plugin inside the Teams page. apply()
// takes the full list from the main process and starts, stops or updates
// plugins to match. A plugin that fails is reported once and left alone
// until it is turned off and on again; the others keep running.
const path = require("node:path");
const { createPageContext } = require("./context");
const { own } = require("./own");

function sameValues(a, b) {
  return JSON.stringify(a ?? {}) === JSON.stringify(b ?? {});
}

// Drops every module loaded from the plugin's folder, so a restart (turned
// on again, or "Recarregar plugins") reads the files again.
function defaultClearRequire(dir) {
  for (const key of Object.keys(require.cache)) {
    if (key === dir || key.startsWith(dir + path.sep)) delete require.cache[key];
  }
}

// The page file must be an absolute path inside the plugin's own folder.
function insideDir(file, dir) {
  if (typeof file !== "string" || typeof dir !== "string" || !path.isAbsolute(file) || !path.isAbsolute(dir)) return false;
  const normal = path.normalize(file);
  return normal === file && normal.startsWith(path.normalize(dir) + path.sep);
}

// Plugin entries come over IPC; copy only their own fields.
function normalize(entry) {
  const list = (key) => (Array.isArray(own(entry, key)) ? [...own(entry, key)] : []);
  const values = own(entry, "values");
  return {
    id: own(entry, "id"),
    dir: own(entry, "dir", null),
    page: own(entry, "page", null),
    styles: list("styles"),
    assetsDirs: list("assetsDirs"),
    frames: own(entry, "frames", "main"),
    revision: Number.isInteger(own(entry, "revision")) ? own(entry, "revision") : 0,
    values: values && typeof values === "object" ? Object.assign(Object.create(null), values) : Object.create(null),
  };
}

const START_TIMEOUT_MS = 5000;

// A plugin's start/stop that never settles must not hold up the others.
function withTimeout(value, ms) {
  let timer;
  return Promise.race([
    Promise.resolve(value),
    new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error("Plugin took too long")), ms);
    }),
  ]).finally(() => clearTimeout(timer));
}

function callOwn(mod, name, ...args) {
  const fn = own(mod, name, null);
  return typeof fn === "function" ? fn.apply(mod, args) : undefined;
}

function createLoader(options) {
  const ipc = own(options, "ipc");
  const document = own(options, "document");
  const observer = own(options, "observer");
  const requireFn = own(options, "requireFn", require);
  const clearRequire = own(options, "clearRequire", defaultClearRequire);
  const readFile = own(options, "readFile");
  const realpath = own(options, "realpath");
  const startTimeoutMs = own(options, "startTimeoutMs", START_TIMEOUT_MS);
  const running = new Map(); // id -> { plugin, page, mod }
  const failed = new Map(); // id -> revision that failed to start
  const reported = new Set();
  let queue = Promise.resolve();

  function report(id) {
    if (reported.has(id)) return;
    reported.add(id);
    ipc.send("teamsty:page:error", id);
  }

  async function start(plugin) {
    const page = createPageContext({ plugin, ipc, document, observer, readFile, realpath, onError: report });
    try {
      for (const css of plugin.styles) page.ctx.injectCSS(css);
      let mod = null;
      const file = plugin.page;
      if (file) {
        if (!insideDir(file, plugin.dir)) throw new Error("Plugin page outside its folder");
        mod = requireFn(file);
        await withTimeout(callOwn(mod, "start", page.ctx), startTimeoutMs);
      }
      running.set(plugin.id, { plugin, page, mod });
    } catch {
      page.dispose();
      if (plugin.page && plugin.dir) clearRequire(plugin.dir);
      failed.set(plugin.id, plugin.revision);
      report(plugin.id);
    }
  }

  async function stop(id) {
    const entry = running.get(id);
    if (!entry) return;
    running.delete(id);
    try {
      await withTimeout(callOwn(entry.mod, "stop"), startTimeoutMs);
    } catch {
      // stop errors do not block cleanup
    }
    entry.page.dispose();
    if (entry.plugin.page && entry.plugin.dir) clearRequire(entry.plugin.dir);
  }

  async function applyNow(plugins) {
    const next = new Map(
      (Array.isArray(plugins) ? plugins : [])
        .map(normalize)
        .filter((p) => typeof p.id === "string")
        .map((p) => [p.id, p]),
    );
    for (const id of [...running.keys()]) {
      const plugin = next.get(id);
      const old = running.get(id).plugin;
      if (!plugin || plugin.page !== old.page || plugin.revision !== old.revision) await stop(id);
    }
    for (const [id, revision] of [...failed]) {
      if (!next.has(id) || next.get(id).revision !== revision) {
        failed.delete(id);
        reported.delete(id);
      }
    }
    for (const plugin of next.values()) {
      const entry = running.get(plugin.id);
      if (entry) {
        if (!sameValues(entry.plugin.values, plugin.values)) {
          entry.plugin = plugin;
          entry.page.settingsChanged(plugin.values ?? {});
        }
      } else if (!failed.has(plugin.id)) {
        reported.delete(plugin.id);
        await start(plugin);
      }
    }
  }

  const serial = (fn) => {
    queue = queue.then(fn, fn);
    return queue;
  };

  return {
    apply: (plugins) => serial(() => applyNow(plugins)),
    dispatch(message) {
      const pluginId = own(message, "pluginId");
      if (typeof pluginId === "string") running.get(pluginId)?.page.emit(own(message, "event"), own(message, "data"));
    },
    stopAll: () => serial(async () => {
      for (const id of [...running.keys()]) await stop(id);
    }),
  };
}

module.exports = { createLoader };
