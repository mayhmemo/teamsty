"use strict";
// Teamsty page-side entry, run by the Teams preload (preload hook) in the
// root window and in every profile view. Nothing is attached to window:
// contextIsolation is off, so page script would see it. Runs once even if
// the page dispatches its own DOMContentLoaded.
const { createSharedObserver } = require("./observer");
const { createLoader } = require("./loader");
const { mountButton } = require("./button");

let started = false;

async function init(config, deps = {}) {
  void config;
  if (started) return;
  started = true;
  try {
    const ipc = deps.ipc ?? require("electron").ipcRenderer;
    const document = deps.document ?? globalThis.document;
    const MutationObserver = deps.MutationObserver ?? globalThis.MutationObserver;

    const observer = createSharedObserver({ document, MutationObserver });
    const loader = createLoader({ ipc, document, observer });
    mountButton({ document, observer, onClick: () => ipc.send("teamsty:page:open-window") });

    let safeMode = false;
    ipc.on("teamsty:page:plugins", (_event, plugins) => {
      if (!safeMode) loader.apply(plugins);
    });
    ipc.on("teamsty:page:event", (_event, message) => loader.dispatch(message));

    const hello = await ipc.invoke("teamsty:page:hello");
    safeMode = Boolean(hello?.safeMode);
    if (!safeMode) await loader.apply(hello?.plugins ?? []);
  } catch (err) {
    console.error(`[teamsty] page init failed (${err?.name})`);
  }
}

module.exports = { init };
