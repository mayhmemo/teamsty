// Themes added by link: https only, at most 2 MB, never HTML. A failed
// download never replaces a cached copy that already works.
const crypto = require("node:crypto");
const fs = require("node:fs");
const { cacheFileFor, MAX_THEME_BYTES } = require("./sources");

const MAX_REDIRECTS = 3;
const TIMEOUT_MS = 15000;
const CSS_TYPES = ["text/css", "text/plain"];

function fail(code, message) {
  return Object.assign(new Error(message), { code });
}

function urlId(url) {
  return `url:${crypto.createHash("sha256").update(url).digest("hex").slice(0, 12)}`;
}

function parseHttps(url) {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    throw fail("invalid-url", "Not a valid URL");
  }
  if (parsed.protocol !== "https:") throw fail("invalid-url", "Only https:// links are allowed");
  return parsed;
}

function createRemoteThemes({ store, cacheDir, fetch, timeoutMs = TIMEOUT_MS }) {
  const state = () => ({ enabled: [], urls: [], ...store.get("themes", {}) });
  const save = (next) => store.set("themes", next);

  // One deadline covers every redirect hop and the body, so a server that
  // never answers (or trickles) fails with "timeout" instead of hanging.
  async function download(url) {
    const signal = AbortSignal.timeout(timeoutMs);
    const lost = () => (signal.aborted ? fail("timeout", "Download timed out") : fail("network", "Download failed"));
    let current = parseHttps(url).href;
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      let response;
      try {
        response = await Promise.race([
          fetch(current, { redirect: "manual", signal }),
          new Promise((_, reject) => signal.addEventListener("abort", reject, { once: true })),
        ]);
      } catch {
        throw lost();
      }
      if (response.status >= 300 && response.status < 400 && response.headers.get("location")) {
        current = parseHttps(new URL(response.headers.get("location"), current).href).href;
        continue;
      }
      if (response.status !== 200) throw fail("http-error", `HTTP ${response.status}`);
      const type = (response.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
      if (Number(response.headers.get("content-length")) > MAX_THEME_BYTES) throw fail("too-large", "Theme is larger than 2 MB");
      let text;
      try {
        text = await Promise.race([
          response.text(),
          new Promise((_, reject) => signal.addEventListener("abort", reject, { once: true })),
        ]);
      } catch {
        throw lost();
      }
      if (Buffer.byteLength(text) > MAX_THEME_BYTES) throw fail("too-large", "Theme is larger than 2 MB");
      if ((type && !CSS_TYPES.includes(type)) || text.trimStart().startsWith("<")) throw fail("not-css", "Not a CSS file");
      return text;
    }
    throw fail("http-error", "Too many redirects");
  }

  async function fetchInto(id, url) {
    const text = await download(url);
    fs.mkdirSync(cacheDir, { recursive: true });
    const file = cacheFileFor(cacheDir, id);
    fs.writeFileSync(`${file}.tmp`, text);
    fs.renameSync(`${file}.tmp`, file);
  }

  return {
    urlId,
    async add(url) {
      const href = parseHttps(url).href;
      const id = urlId(href);
      await fetchInto(id, href);
      const next = state();
      if (!next.urls.some((u) => u.id === id)) next.urls.push({ id, url: href });
      save(next);
      return { id };
    },
    async refresh(id) {
      const entry = state().urls.find((u) => u.id === id);
      if (!entry) throw fail("invalid-url", "Unknown theme");
      await fetchInto(id, entry.url);
    },
    remove(id) {
      const next = state();
      if (!next.urls.some((u) => u.id === id)) return; // the id builds a file path: only known ones
      next.urls = next.urls.filter((u) => u.id !== id);
      next.enabled = next.enabled.filter((e) => e !== id);
      save(next);
      fs.rmSync(cacheFileFor(cacheDir, id), { force: true });
    },
  };
}

module.exports = { createRemoteThemes, urlId };
