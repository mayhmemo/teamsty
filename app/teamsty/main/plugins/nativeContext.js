// The ctx a plugin's native part (main process) receives in start(ctx).
// Everything it registers is dropped by dispose() when the plugin stops.
const fs = require("node:fs");
const { createJsonStorage, createSecrets } = require("./storage");

// Lines also go to the Developer section's buffer (`logs`), when there is one.
function createLog(id, logs) {
  const prefix = `[teamsty:${id}]`;
  const line = (level) => (...args) => {
    console[level](prefix, ...args);
    logs?.add(level, id, args);
  };
  return { info: line("info"), warn: line("warn"), error: line("error") };
}

function createNativeContext({ manifest, paths, values, fetch, safeStorage, pages, logs }) {
  const id = manifest.id;
  const exposed = new Map();
  const settingsListeners = new Set();
  let current = values;
  let disposed = false;

  const event = (name, data) => ({ pluginId: id, event: String(name), data });

  const ctx = {
    expose(methods) {
      if (disposed) return;
      for (const [name, fn] of Object.entries(methods ?? {})) {
        if (typeof fn === "function") exposed.set(name, fn);
      }
    },
    emit(name, data) {
      if (!disposed) pages.broadcast("teamsty:page:event", event(name, data));
    },
    emitTo(profileKey, name, data) {
      if (!disposed) pages.sendTo(profileKey, "teamsty:page:event", event(name, data));
    },
    storage: createJsonStorage(paths.storage),
    secrets: createSecrets(paths.secrets, safeStorage),
    fetch: (...args) => fetch(...args),
    get cacheDir() {
      fs.mkdirSync(paths.cacheDir, { recursive: true });
      return paths.cacheDir;
    },
    settings: {
      get: () => ({ ...current }),
      onChange(fn) {
        settingsListeners.add(fn);
        return () => settingsListeners.delete(fn);
      },
    },
    log: createLog(id, logs),
  };

  return {
    ctx,
    exposed,
    settingsChanged(next) {
      current = next;
      for (const fn of settingsListeners) {
        try {
          fn({ ...next });
        } catch (err) {
          console.error(`[teamsty:${id}] settings listener failed (${err?.name})`);
        }
      }
    },
    dispose() {
      disposed = true;
      exposed.clear();
      settingsListeners.clear();
    },
  };
}

module.exports = { createNativeContext };
