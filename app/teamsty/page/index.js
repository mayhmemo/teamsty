"use strict";
// Teamsty page-side entry, run by the Teams preload (preload hook) in the
// root window and in every profile view. Nothing is attached to window:
// contextIsolation is off, so page script would see it. Runs once even if
// the page dispatches its own DOMContentLoaded. Every option is read with
// own(): page script can add properties to Object.prototype before this runs.
// Only Teams hosts get the page side (sign-in pages in the same window do not).
const { isTeamsHost } = require("../../helpers/teamsHosts");
const { own } = require("./own");
const { createSharedObserver } = require("./observer");
const { createLoader } = require("./loader");
const { mountButton } = require("./button");
const { mountSplash } = require("./splash");

const HELLO_ATTEMPTS = 10;
const HELLO_RETRY_MS = 1000;

let started = false;

async function init(config, deps) {
  void config;
  if (started) return;
  try {
    const hostname = own(deps, "hostname") ?? globalThis.location?.hostname;
    if (typeof hostname !== "string" || !isTeamsHost(hostname)) return;
    started = true;
    const ipc = own(deps, "ipc") ?? require("electron").ipcRenderer;
    const document = own(deps, "document") ?? globalThis.document;
    const MutationObserver = own(deps, "MutationObserver") ?? globalThis.MutationObserver;
    const retryDelayMs = own(deps, "retryDelayMs") ?? HELLO_RETRY_MS;

    const observer = createSharedObserver({ document, MutationObserver });
    const loader = createLoader({ ipc, document, observer });
    mountButton({ document, observer, onClick: () => ipc.send("teamsty:page:open-window") });

    let safeMode = false;
    ipc.on("teamsty:page:plugins", (_event, plugins) => {
      if (!safeMode) loader.apply(plugins);
    });
    ipc.on("teamsty:page:event", (_event, message) => loader.dispatch(message));

    // The main process registers its handlers once the window exists; a page
    // that loads first retries for a while instead of giving up.
    let hello = null;
    for (let attempt = 1; !hello; attempt++) {
      try {
        hello = await ipc.invoke("teamsty:page:hello");
      } catch (err) {
        if (attempt >= HELLO_ATTEMPTS) throw err;
        await new Promise((resolve) => setTimeout(resolve, retryDelayMs));
      }
    }
    safeMode = own(hello, "safeMode") === true;
    // Only looks: the rabbit shows in safe mode too. Off only when main says so.
    if (own(hello, "splash") !== false) mountSplash({ document, observer });
    if (!safeMode) await loader.apply(own(hello, "plugins") ?? []);
  } catch (err) {
    console.error(`[teamsty] page init failed (${err?.name})`);
  }
}

module.exports = { init };
