// Decor, parte nativa: liga o núcleo do teams-decor (lib/service.js) ao Teamsty.
// Cada perfil tem a sua chave e o seu GUID; o servidor e o cache são do plugin todo.
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { createDecorService, createIdentity, userError } = require("./lib/service.js");
const { createKeyStore } = require("./native/keyStore.js");
const { createImageStore } = require("./native/imageStore.js");

const GUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const MAX_BACKUP = 10_000;
// A página reenvia o GUID a cada 5 min; sem notícia por mais que isso, a conta saiu ou o Teams fechou.
const GUID_TTL_MS = 10 * 60_000;
const PAGE_AND_PANEL = new Set(["lookup", "decorationImage"]);
const NEEDS_GUID = new Set(["getMine", "setDecoration", "removeDecoration"]);
const MIME = { ".svg": "image/svg+xml", ".webp": "image/webp", ".png": "image/png", ".gif": "image/gif" };

const ONLY_PANEL = "Disponível só no painel.";
const ONLY_TEAMS = "Disponível só no Teams.";
const OPEN_TEAMS = "Abra o Teams neste perfil para escolher sua decoração.";
const BAD_BACKUP = "Arquivo inválido: não é um backup do Teams Decor.";
const NO_SECRETS = "Este sistema não tem onde guardar a chave com segurança.";

function memorySession() {
  const data = new Map();
  return {
    get: (keys) => Object.fromEntries(keys.filter((k) => data.has(k)).map((k) => [k, data.get(k)])),
    set: (obj) => {
      for (const [k, v] of Object.entries(obj)) data.set(k, v);
    },
    remove: (key) => data.delete(key),
    clear: () => data.clear(),
  };
}

function builtinCatalog() {
  const dir = path.join(__dirname, "decorations");
  const list = JSON.parse(fs.readFileSync(path.join(dir, "catalog.json"), "utf8"));
  return list.map((d) => {
    const mime = MIME[path.extname(d.file).toLowerCase()] ?? "application/octet-stream";
    const data = fs.readFileSync(path.join(dir, path.basename(d.file))).toString("base64");
    return { id: d.id, name: d.name, src: `data:${mime};base64,${data}` };
  });
}

function start(ctx, { now = Date.now } = {}) {
  const guids = new Map(); // perfil -> { guid, at }
  const guidOf = (profile) => {
    const entry = guids.get(profile);
    return entry && now() - entry.at < GUID_TTL_MS ? entry.guid : null;
  };
  const identities = new Map();

  const service = createDecorService({
    fetch: ctx.fetch,
    defaultApiBase: "",
    now,
    settings: {
      get: (key) => ctx.storage.get(key),
      set: (key, value) => ctx.storage.set(key, value),
      remove: (key) => ctx.storage.delete(key),
    },
    session: memorySession(),
    images: createImageStore(ctx.cacheDir),
    notifyChanged: () => ctx.emit("changed"),
  });

  function identityOf(call) {
    const profile = call.caller.profileId;
    if (!identities.has(profile)) {
      const keyStore = createKeyStore(call.profileSecrets);
      const storage = call.profileStorage;
      identities.set(profile, createIdentity({
        keyStore: {
          load: () => keyStore.load().catch(secretsError),
          save: (pair) => keyStore.save(pair).catch(secretsError),
        },
        ownHash: { get: () => storage.get("ownHash", null), set: (hash) => storage.set("ownHash", hash) },
        findGuid: async () => guidOf(profile),
      }));
    }
    return identities.get(profile);
  }

  function secretsError(err) {
    throw err?.code === "secrets-unavailable" ? userError(NO_SECRETS) : err;
  }

  const fromPanel = (call) => call.caller.source === "panel";

  function serviceMethod(type) {
    return async (call, msg) => {
      if (!PAGE_AND_PANEL.has(type) && !fromPanel(call)) throw userError(ONLY_PANEL);
      // O GUID nunca vem de quem chama: é o que a página do perfil informou.
      const rest = { ...(msg && typeof msg === "object" ? msg : {}) };
      delete rest.guid;
      const identity = identityOf(call);
      if (NEEDS_GUID.has(type) && !(await identity.findGuid())) throw userError(OPEN_TEAMS);
      if (type === "importKey" && String(rest.backup ?? "").length > MAX_BACKUP) throw userError(BAD_BACKUP);
      return service.handle(type, rest, identity);
    };
  }

  const methods = Object.fromEntries(service.types.map((type) => [type, serviceMethod(type)]));

  methods.builtinCatalog = async (call) => {
    if (!fromPanel(call)) throw userError(ONLY_PANEL);
    return builtinCatalog();
  };
  methods.whoami = async (call) => {
    if (!fromPanel(call)) throw userError(ONLY_PANEL);
    return { guid: guidOf(call.caller.profileId) };
  };
  // A página informa o GUID de quem está logado naquele perfil.
  methods.me = async (call, guid) => {
    if (fromPanel(call)) throw userError(ONLY_TEAMS);
    if (typeof guid !== "string" || !GUID_RE.test(guid)) return false;
    guids.set(call.caller.profileId, { guid, at: now() });
    return true;
  };

  ctx.expose(methods);
}

module.exports = { start };
