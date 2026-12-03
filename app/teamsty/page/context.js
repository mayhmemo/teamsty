"use strict";
// The ctx a plugin's page part receives in start(ctx). It lives only in the
// preload's closures (never on window), and everything registered through it
// is undone by dispose() when the plugin stops.
const fs = require("node:fs");
const path = require("node:path");
const { own } = require("./own");

const MIME = {
  ".png": "image/png",
  ".apng": "image/apng",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".json": "application/json",
};

function createLog(id) {
  const prefix = `[teamsty:${id}]`;
  return {
    info: (...args) => console.info(prefix, ...args),
    warn: (...args) => console.warn(prefix, ...args),
    error: (...args) => console.error(prefix, ...args),
  };
}

function createPageContext(options) {
  const plugin = own(options, "plugin");
  const ipc = own(options, "ipc");
  const document = own(options, "document");
  const observer = own(options, "observer");
  const readFile = own(options, "readFile") ?? fs.readFileSync;
  const realpath = own(options, "realpath") ?? fs.realpathSync;
  const onError = own(options, "onError") ?? (() => {});
  const id = plugin.id;
  const cleanups = new Set();
  const eventListeners = new Map(); // event -> Set<fn>
  const settingsListeners = new Set();
  const assetCache = new Map();
  let values = { ...plugin.values };
  let disposed = false;

  const track = (undo) => {
    let done = false;
    const run = () => {
      if (done) return;
      done = true;
      cleanups.delete(run);
      undo();
    };
    cleanups.add(run);
    return run;
  };

  const safely = (fn, ...args) => {
    try {
      fn(...args);
    } catch {
      onError(id);
    }
  };

  function resolveAsset(relPath) {
    if (typeof relPath !== "string" || !relPath || path.isAbsolute(relPath)) throw new Error("Invalid asset path");
    const full = realpath(path.resolve(plugin.dir, relPath));
    const allowed = (plugin.assetsDirs ?? []).some((dir) => full === dir || full.startsWith(dir + path.sep));
    if (!allowed) throw new Error("Asset outside the plugin's assets");
    return full;
  }

  const ctx = {
    native: {
      async call(method, ...args) {
        const result = await ipc.invoke("teamsty:page:call", id, method, args);
        if (own(result, "ok") === true) return own(result, "value");
        const code = own(result, "code");
        const message = code === "user" && typeof own(result, "message") === "string" ? own(result, "message") : "Plugin call failed";
        throw Object.assign(new Error(message), { code: typeof code === "string" ? code : "plugin-error" });
      },
      on(event, fn) {
        if (disposed) return () => {};
        if (!eventListeners.has(event)) eventListeners.set(event, new Set());
        eventListeners.get(event).add(fn);
        return track(() => eventListeners.get(event)?.delete(fn));
      },
    },
    settings: {
      get: () => ({ ...values }),
      onChange(fn) {
        if (disposed) return () => {};
        settingsListeners.add(fn);
        return track(() => settingsListeners.delete(fn));
      },
    },
    injectCSS(css) {
      if (disposed) return () => {};
      const style = document.createElement("style");
      style.setAttribute("data-teamsty-plugin", id);
      style.textContent = String(css);
      (document.head ?? document.documentElement).appendChild(style);
      return track(() => style.remove());
    },
    assetUrl(relPath) {
      const full = resolveAsset(relPath);
      if (!assetCache.has(full)) {
        const mime = MIME[path.extname(full).toLowerCase()] ?? "application/octet-stream";
        assetCache.set(full, `data:${mime};base64,${Buffer.from(readFile(full)).toString("base64")}`);
      }
      return assetCache.get(full);
    },
    observe(selector, fn) {
      if (disposed) return () => {};
      // Wrapped so an error is reported against this plugin.
      return track(observer.observe(selector, (el) => safely(fn, el)));
    },
    log: createLog(id),
  };

  return {
    ctx,
    emit(event, data) {
      if (disposed) return;
      for (const fn of [...(eventListeners.get(event) ?? [])]) safely(fn, data);
    },
    settingsChanged(next) {
      if (disposed) return;
      values = { ...next };
      for (const fn of [...settingsListeners]) safely(fn, { ...values });
    },
    dispose() {
      disposed = true;
      for (const undo of [...cleanups]) {
        try {
          undo();
        } catch {
          // keep undoing the rest
        }
      }
      eventListeners.clear();
      settingsListeners.clear();
      assetCache.clear();
    },
  };
}

module.exports = { createPageContext };
