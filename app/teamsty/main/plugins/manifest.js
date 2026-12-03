// Reads and validates a plugin's plugin.json (spec 7.1). Paths come back
// absolute and checked: a plugin can only point at files inside its own
// folder. Errors are short Portuguese texts for the plugin list, never paths.
const fs = require("node:fs");
const path = require("node:path");

const API_VERSION = 1;
const ID_RE = /^[a-z0-9][a-z0-9-]{1,31}$/;
const FRAMES = ["main", "all"];
const TYPES = ["boolean", "string", "number", "select"];
const MAX_STRING = 1000;

const INVALID = "plugin.json ausente ou inválido";

function failure(error) {
  return { ok: false, error };
}

function inside(realDir, dir, rel, { file = true } = {}) {
  if (typeof rel !== "string" || !rel || path.isAbsolute(rel)) return null;
  try {
    const real = fs.realpathSync(path.join(dir, rel));
    if (real !== realDir && !real.startsWith(realDir + path.sep)) return null;
    const stat = fs.statSync(real);
    if (file && !stat.isFile()) return null;
    return real;
  } catch {
    return null;
  }
}

function valueMatches(def, value) {
  switch (def.type) {
    case "boolean":
      return typeof value === "boolean";
    case "string":
      return typeof value === "string" && value.length <= MAX_STRING;
    case "number":
      return typeof value === "number" && Number.isFinite(value);
    case "select":
      return def.options.some((o) => o.value === value);
    default:
      return false;
  }
}

function validDefinition(def) {
  if (!def || typeof def !== "object" || !TYPES.includes(def.type) || typeof def.label !== "string") return false;
  if (def.type === "select") {
    const ok = Array.isArray(def.options) && def.options.length > 0 &&
      def.options.every((o) => o && typeof o.label === "string" && ["string", "number"].includes(typeof o.value));
    if (!ok) return false;
  }
  return valueMatches(def, def.default);
}

function isValidSetting(schema, key, value) {
  const def = Object.hasOwn(schema ?? {}, key) ? schema[key] : null;
  return Boolean(def) && valueMatches(def, value);
}

function settingsDefaults(schema) {
  return Object.fromEntries(Object.entries(schema ?? {}).map(([key, def]) => [key, def.default]));
}

function readManifest(dir) {
  let raw;
  try {
    raw = JSON.parse(fs.readFileSync(path.join(dir, "plugin.json"), "utf8"));
  } catch {
    return failure(INVALID);
  }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return failure(INVALID);
  if (raw.apiVersion !== API_VERSION) return failure("Requer uma versão mais nova do Teamsty");
  if (typeof raw.id !== "string" || !ID_RE.test(raw.id) || raw.id !== path.basename(dir)) return failure("id inválido");
  if (typeof raw.name !== "string" || !raw.name.trim() || typeof raw.version !== "string") return failure(INVALID);

  const frames = raw.frames ?? "main";
  if (!FRAMES.includes(frames)) return failure(INVALID);

  const realDir = fs.realpathSync(dir);
  const resolveOne = (field) => {
    if (raw[field] == null) return { value: null };
    const value = inside(realDir, dir, raw[field]);
    return value ? { value } : { error: `arquivo fora do plugin: ${field}` };
  };
  const resolveList = (field, options) => {
    const list = raw[field] ?? [];
    if (!Array.isArray(list)) return { error: INVALID };
    const values = list.map((rel) => inside(realDir, dir, rel, options));
    return values.every(Boolean) ? { value: values } : { error: `arquivo fora do plugin: ${field}` };
  };

  if (raw.panel != null && (typeof raw.panel !== "string" || !/\.html$/i.test(raw.panel))) return failure(INVALID);

  const page = resolveOne("page");
  const native = resolveOne("native");
  const panel = resolveOne("panel");
  const styles = resolveList("styles");
  const assets = resolveList("assets", { file: false });
  for (const r of [page, native, panel, styles, assets]) if (r.error) return failure(r.error);

  const settings = raw.settings ?? {};
  if (typeof settings !== "object" || Array.isArray(settings)) return failure(INVALID);
  for (const [key, def] of Object.entries(settings)) {
    if (!validDefinition(def)) return failure(`configuração inválida: ${key}`);
  }

  return {
    ok: true,
    manifest: {
      id: raw.id,
      name: raw.name.trim(),
      description: typeof raw.description === "string" ? raw.description : "",
      version: raw.version,
      authors: Array.isArray(raw.authors) ? raw.authors.filter((a) => typeof a === "string") : [],
      apiVersion: raw.apiVersion,
      dir: realDir,
      page: page.value,
      native: native.value,
      panel: panel.value,
      styles: styles.value,
      assets: assets.value,
      frames,
      settings,
      requiresReload: raw.requiresReload === true,
    },
  };
}

module.exports = { readManifest, settingsDefaults, isValidSetting, API_VERSION };
