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
    entry.queue = entry.queue.then(async () => {
      if (entry.key) {
        const key = entry.key;
        entry.key = null;
        await wc.removeInsertedCSS(key).catch(() => {});
      }
      if (css) entry.key = await wc.insertCSS(css).catch(() => null);
    });
    return track(entry.queue);
  }

  function applySub(webFrame) {
    return track(
      Promise.resolve()
        .then(() => webFrame.executeJavaScript(frameScript(css)))
        .catch((err) => console.debug("[teamsty] frame CSS update skipped:", err?.message)),
    );
  }

  function register(wc) {
    if (entries.has(wc)) return;
    entries.set(wc, { key: null, queue: Promise.resolve() });
    wc.on("did-finish-load", () => {
      const entry = entries.get(wc);
      if (entry) entry.key = null; // a new document has none of our CSS
      applyMain(wc);
    });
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
        for (const frame of wc.mainFrame?.framesInSubtree ?? []) {
          if (frame !== wc.mainFrame) work.push(applySub(frame));
        }
      }
      return Promise.all(work).then(() => {});
    },
    idle: () => Promise.all([...pending]).then(() => {}),
    size: () => entries.size,
  };
}

module.exports = { createInjector, frameScript };
