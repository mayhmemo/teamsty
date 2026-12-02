// Applies Teamsty's composed CSS to every Teams webContents (root window and
// profile views) and all of their frames. Main frames use insertCSS (exempt
// from page CSP, removable by key); subframes get a single
// <style id="teamsty-themes"> kept in sync, the way upstream's customCSS
// reaches the Teams V2 iframes.
const STYLE_ID = "teamsty-themes";

function frameScript(css) {
  // The CSS only ever enters the script as a JSON string literal.
  return `(() => {
  const css = ${JSON.stringify(css)};
  let el = document.getElementById(${JSON.stringify(STYLE_ID)});
  if (!css) { if (el) el.remove(); return; }
  if (!el) {
    el = document.createElement("style");
    el.id = ${JSON.stringify(STYLE_ID)};
    (document.head || document.documentElement).appendChild(el);
  }
  el.textContent = css;
})();`;
}

function defaultFromFrame(webFrame) {
  try {
    return require("electron").webContents.fromFrame(webFrame) ?? null;
  } catch {
    return null; // disposed frame, or no Electron (unit tests)
  }
}

function createInjector({ fromFrame = defaultFromFrame } = {}) {
  let css = "";
  const entries = new Map(); // webContents -> { key, queue }
  const pending = new Set();

  function track(promise) {
    pending.add(promise);
    promise.finally(() => pending.delete(promise));
    return promise;
  }

  function applyMain(wc) {
    const entry = entries.get(wc);
    if (!entry) return Promise.resolve();
    // A failed step is logged and dropped, so the queue keeps serving later
    // updates for this webContents.
    entry.queue = entry.queue
      .then(async () => {
        if (entry.key) {
          const key = entry.key;
          entry.key = null;
          await wc.removeInsertedCSS(key);
        }
        if (css) entry.key = await wc.insertCSS(css);
      })
      .catch((err) => console.debug("[teamsty] main frame CSS update skipped:", err?.name));
    return track(entry.queue);
  }

  function applySub(webFrame) {
    return track(
      Promise.resolve()
        .then(() => webFrame.executeJavaScript(frameScript(css)))
        .catch((err) => console.debug("[teamsty] frame CSS update skipped:", err?.name)),
    );
  }

  function register(wc) {
    if (entries.has(wc)) return;
    entries.set(wc, { key: null, queue: Promise.resolve() });
    // Removing a key the new document never had is a harmless no-op, so the
    // key is kept: dropping it here could orphan CSS from an apply that
    // finished just before this event.
    wc.on("did-finish-load", () => applyMain(wc));
    wc.once("destroyed", () => entries.delete(wc));
  }

  return {
    attachFrame(webFrame, { isMainFrame = false } = {}) {
      const wc = fromFrame(webFrame);
      if (!wc) return Promise.resolve();
      register(wc);
      return isMainFrame ? applyMain(wc) : applySub(webFrame);
    },
    setCss(next) {
      css = typeof next === "string" ? next : "";
      const work = [];
      for (const wc of entries.keys()) {
        work.push(applyMain(wc));
        try {
          const main = wc.mainFrame;
          for (const frame of main?.framesInSubtree ?? []) {
            if (frame !== main) work.push(applySub(frame));
          }
        } catch (err) {
          console.debug("[teamsty] frames unavailable:", err?.name); // webContents going away
        }
      }
      return Promise.all(work).then(() => {});
    },
    idle: () => Promise.all([...pending]).then(() => {}),
    size: () => entries.size,
  };
}

module.exports = { createInjector, frameScript };
