"use strict";
// Runs the page part of each enabled plugin inside the Teams page. apply()
// takes the full list from the main process and starts, stops or updates
// plugins to match. A plugin that fails is reported once and left alone
// until it is turned off and on again; the others keep running.
const { createPageContext } = require("./context");

function sameValues(a, b) {
  return JSON.stringify(a ?? {}) === JSON.stringify(b ?? {});
}

function defaultClearRequire(file) {
  try {
    delete require.cache[require.resolve(file)];
  } catch {
    // not loaded
  }
}

function createLoader({ ipc, document, observer, requireFn = require, clearRequire = defaultClearRequire, readFile, realpath }) {
  const running = new Map(); // id -> { plugin, page, mod }
  const failed = new Set(); // ids that failed to start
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
      for (const css of plugin.styles ?? []) page.ctx.injectCSS(css);
      let mod = null;
      if (plugin.page) {
        mod = requireFn(plugin.page);
        await mod?.start?.(page.ctx);
      }
      running.set(plugin.id, { plugin, page, mod });
    } catch {
      page.dispose();
      failed.add(plugin.id);
      report(plugin.id);
    }
  }

  async function stop(id) {
    const entry = running.get(id);
    if (!entry) return;
    running.delete(id);
    try {
      await entry.mod?.stop?.();
    } catch {
      // stop errors do not block cleanup
    }
    entry.page.dispose();
    if (entry.plugin.page) clearRequire(entry.plugin.page);
  }

  async function applyNow(plugins) {
    const next = new Map((Array.isArray(plugins) ? plugins : []).map((p) => [p.id, p]));
    for (const id of [...running.keys()]) {
      if (!next.has(id) || next.get(id).page !== running.get(id).plugin.page) await stop(id);
    }
    for (const id of [...failed]) {
      if (!next.has(id)) {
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
    dispatch({ pluginId, event, data } = {}) {
      running.get(pluginId)?.page.emit(event, data);
    },
    stopAll: () => serial(async () => {
      for (const id of [...running.keys()]) await stop(id);
    }),
  };
}

module.exports = { createLoader };
