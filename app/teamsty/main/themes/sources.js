// Lists every theme Teamsty can apply, from four sources:
//   builtin: upstream's bundled themes (app/assets/css)
//   folder:  upstream-format theme folders (<themes>/<dir>/theme.json)
//   file:    loose Vencord-style .css files directly in <themes>
//   url:     themes added by link, cached in <cache>
// Reading never executes theme content, and one bad theme never hides the rest.
const fs = require("node:fs");
const path = require("node:path");
const { BUILTIN_THEMES, discoverThemes } = require("../../../customCSS/themes");

const MAX_THEME_BYTES = 2 * 1024 * 1024;
const META_KEYS = ["name", "author", "description", "version"];

function parseCssMeta(cssText) {
  const match = /^\s*\/\*\*([\s\S]*?)\*\//.exec(cssText);
  if (!match) return {};
  const meta = {};
  for (const key of META_KEYS) {
    const value = new RegExp(`@${key}[ \\t]+([^\\n@]*)`).exec(match[1])?.[1]?.replace(/\*+\s*$/, "").trim();
    if (value) meta[key] = value;
  }
  return meta;
}

function cacheFileFor(cacheDir, id) {
  return path.join(cacheDir, `${id.replace(":", "-")}.css`);
}

function readSmallFile(filePath) {
  const stat = fs.statSync(filePath);
  if (!stat.isFile() || stat.size > MAX_THEME_BYTES) return null;
  return fs.readFileSync(filePath, "utf8");
}

function fileThemes(themesDir) {
  let entries;
  try {
    entries = fs.readdirSync(themesDir, { withFileTypes: true });
  } catch {
    return [];
  }
  const realDir = fs.realpathSync(themesDir);
  return entries
    .filter((e) => e.name.toLowerCase().endsWith(".css") && (e.isFile() || e.isSymbolicLink()))
    .sort((a, b) => (a.name < b.name ? -1 : Number(a.name > b.name)))
    .flatMap((entry) => {
      try {
        const cssPath = path.join(themesDir, entry.name);
        if (path.dirname(fs.realpathSync(cssPath)) !== realDir) {
          console.warn("[teamsty] Ignoring theme file that points outside the themes folder.");
          return [];
        }
        const text = readSmallFile(cssPath);
        if (text == null) {
          console.warn("[teamsty] Ignoring theme file that is too large or not a file.");
          return [];
        }
        const meta = parseCssMeta(text);
        return [{ id: `file:${entry.name}`, source: "file", ...meta, name: meta.name ?? entry.name.replace(/\.css$/i, ""), cssPath }];
      } catch {
        console.warn("[teamsty] Ignoring unreadable theme file.");
        return [];
      }
    });
}

function nameFromUrl(url) {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return String(url);
  }
  const last = parsed.pathname.split("/").pop();
  if (!last) return parsed.hostname;
  try {
    return decodeURIComponent(last).replace(/\.css$/i, "") || parsed.hostname;
  } catch {
    return parsed.hostname;
  }
}

// A link whose CSS was never downloaded (or was deleted) still lists, marked
// missing, so it can be refreshed or removed; it adds nothing to the CSS.
function urlThemes(cacheDir, urls) {
  return urls.map(({ id, url }) => {
    const cssPath = cacheFileFor(cacheDir, id);
    let text;
    try {
      text = readSmallFile(cssPath);
    } catch {
      text = null;
    }
    if (text == null) return { id, source: "url", name: nameFromUrl(url), url, missing: true };
    const meta = parseCssMeta(text);
    return { id, source: "url", ...meta, name: meta.name ?? nameFromUrl(url), cssPath, url };
  });
}

function listThemes({ configPath, themesDir, cacheDir, urls = [] }) {
  const builtin = BUILTIN_THEMES.map((t) => ({ id: `builtin:${t.id}`, source: "builtin", name: t.name, cssPath: t.cssPath }));
  const folder = discoverThemes(configPath).map((t) => ({
    id: `folder:${t.id}`,
    source: "folder",
    name: t.name,
    ...(t.author && { author: t.author }),
    ...(t.description && { description: t.description }),
    cssPath: t.cssPath,
  }));
  return [...builtin, ...folder, ...fileThemes(themesDir), ...urlThemes(cacheDir, urls)];
}

module.exports = { parseCssMeta, listThemes, cacheFileFor, MAX_THEME_BYTES };
