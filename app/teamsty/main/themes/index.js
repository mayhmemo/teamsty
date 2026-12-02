// Teamsty theme service: lists themes, keeps which are on, composes their
// CSS with QuickCSS and hands it to the injector, live-reloading on edits.
// The injector is a process-wide singleton so frame hooks can attach frames
// before the service exists.
const EventEmitter = require("node:events");
const fs = require("node:fs");
const path = require("node:path");
const { createInjector } = require("./injector");
const { listThemes, MAX_THEME_BYTES } = require("./sources");
const { createThemeState } = require("./state");
const { createRemoteThemes } = require("./remote");

const DEBOUNCE_MS = 200;
const IMPORT_RE = /^[ \t]*@import\s[^;]*;[ \t]*(?:\r?\n)?/gm;
const QUICKCSS_FILE = "quickcss.css";

let injector = null;
let service = null;

function getInjector() {
  injector ??= createInjector();
  return injector;
}

function fail(code, message) {
  return Object.assign(new Error(message), { code });
}

function writeAtomic(file, text) {
  fs.writeFileSync(`${file}.tmp`, text);
  fs.renameSync(`${file}.tmp`, file);
}

function readCss(cssPath) {
  try {
    if (fs.statSync(cssPath).size > MAX_THEME_BYTES) {
      console.warn("[teamsty] Ignoring theme larger than 2 MB.");
      return null;
    }
    return fs.readFileSync(cssPath, "utf8");
  } catch {
    return null;
  }
}

// disabled (safe mode): everything still lists and saves, but no CSS is
// applied and no files are watched.
function createThemeService({ store, userData, configPath, fetch, injector: target, watch = fs.watch, disabled = false }) {
  const themesDir = path.join(userData, "themes");
  const quickCssPath = path.join(userData, QUICKCSS_FILE);
  const cacheDir = path.join(userData, "teamsty-theme-cache");
  const events = new EventEmitter();
  const state = createThemeState(store);
  const remote = createRemoteThemes({ store, cacheDir, fetch });
  const watchers = [];
  let timer = null;
  let closed = false;

  fs.mkdirSync(themesDir, { recursive: true });
  if (!fs.existsSync(quickCssPath)) fs.writeFileSync(quickCssPath, "");

  const urls = () => ({ urls: [], ...store.get("themes", {}) }).urls;
  const allThemes = () => listThemes({ configPath, themesDir, cacheDir, urls: urls() });

  function list() {
    const themes = allThemes();
    const byId = new Map(themes.map((t) => [t.id, t]));
    const enabled = state.enabled().filter((id) => byId.has(id));
    const on = new Set(enabled);
    return [
      ...enabled.map((id) => ({ ...byId.get(id), enabled: true })),
      ...themes.filter((t) => !on.has(t.id)).map((t) => ({ ...t, enabled: false })),
    ];
  }

  function getQuickCss() {
    return readCss(quickCssPath) ?? "";
  }

  function compose() {
    const parts = list()
      .filter((t) => t.enabled)
      .map((t) => [t.id, readCss(t.cssPath)])
      .filter(([, css]) => css != null);
    parts.push(["quickcss", getQuickCss()]);
    // @import only works before every other rule, so imports from all themes
    // and QuickCSS move to the top of the one composed sheet, in order.
    const imports = [];
    const body = parts
      .map(([id, css]) => {
        const rest = css.replace(IMPORT_RE, (line) => {
          imports.push(line.trim());
          return "";
        });
        return `\n/* teamsty: ${id} */\n${rest}`;
      })
      .join("");
    return imports.length ? `${imports.join("\n")}\n${body}` : body;
  }

  function apply() {
    if (closed) return;
    try {
      target.setCss(disabled ? "" : compose());
    } catch (err) {
      console.warn("[teamsty] Could not apply themes:", err?.name);
    }
    events.emit("changed");
  }

  function schedule() {
    clearTimeout(timer);
    timer = setTimeout(apply, DEBOUNCE_MS);
  }

  function observe(dir, filter) {
    try {
      const watcher = watch(dir, (_event, filename) => {
        if (!filter || String(filename) === filter) schedule();
      });
      watcher.on?.("error", () => console.warn("[teamsty] Stopped watching a themes folder."));
      watchers.push(watcher);
    } catch {
      console.warn("[teamsty] Could not watch a themes folder; edits apply on the next change.");
    }
  }

  // The QuickCSS file is watched through its folder: editors that save by
  // renaming would otherwise leave a watch on the old file.
  if (!disabled) {
    observe(themesDir);
    observe(userData, QUICKCSS_FILE);
  }
  apply();

  function uniqueName(base) {
    const ext = path.extname(base);
    const stem = path.basename(base, ext);
    let name = `${stem}${ext}`;
    for (let n = 1; fs.existsSync(path.join(themesDir, name)); n++) name = `${stem}-${n}${ext}`;
    return name;
  }

  return {
    list,
    setEnabled(id, on) {
      state.setEnabled(id, Boolean(on));
      apply();
    },
    // toIndex is a position in the visible list; enabled may also hold ids of
    // themes that are gone for now, so the move is anchored on a visible id.
    move(id, toIndex) {
      const visible = list().filter((t) => t.enabled).map((t) => t.id);
      if (!visible.includes(id)) return;
      const others = visible.filter((v) => v !== id);
      const target = Math.max(0, Math.min(toIndex, others.length));
      const raw = state.enabled().filter((e) => e !== id);
      const rawIndex = target < others.length ? raw.indexOf(others[target]) : raw.indexOf(others.at(-1)) + 1;
      state.move(id, rawIndex);
      apply();
    },
    async addUrl(url) {
      const result = await remote.add(url);
      apply();
      return result;
    },
    async refreshUrl(id) {
      await remote.refresh(id);
      apply();
    },
    removeUrl(id) {
      remote.remove(id);
      apply();
    },
    importFile(srcPath) {
      if (path.extname(srcPath).toLowerCase() !== ".css") throw fail("not-css", "Not a CSS file");
      const stat = fs.statSync(srcPath);
      if (!stat.isFile()) throw fail("not-css", "Not a CSS file");
      if (stat.size > MAX_THEME_BYTES) throw fail("too-large", "Theme is larger than 2 MB");
      const name = uniqueName(path.basename(srcPath));
      fs.copyFileSync(srcPath, path.join(themesDir, name), fs.constants.COPYFILE_EXCL);
      apply();
      return { id: `file:${name}` };
    },
    getQuickCss,
    setQuickCss(text) {
      const css = String(text ?? "");
      if (Buffer.byteLength(css) > MAX_THEME_BYTES) throw fail("too-large", "QuickCSS is larger than 2 MB");
      writeAtomic(quickCssPath, css);
      apply();
    },
    paths: () => ({ themesDir, quickCssPath }),
    on: (name, fn) => events.on(name, fn),
    close() {
      closed = true;
      clearTimeout(timer);
      for (const w of watchers) w.close();
      watchers.length = 0;
    },
  };
}

function initThemeService(options) {
  service?.close();
  service = createThemeService({ injector: getInjector(), ...options });
  return service;
}

function getThemeService() {
  return service;
}

module.exports = { getInjector, createThemeService, initThemeService, getThemeService };
