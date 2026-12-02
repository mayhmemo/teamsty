// Plugin data on disk: one JSON file per store, written atomically, and a
// secrets file whose values are encrypted with Electron's safeStorage. Without
// encryption the secrets API fails instead of ever writing plain text.
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

const SAFE_PROFILE = /^[\w-]{1,64}$/;

function fail(code, message) {
  return Object.assign(new Error(message), { code });
}

function writeAtomic(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(`${file}.tmp`, JSON.stringify(data));
  fs.renameSync(`${file}.tmp`, file);
}

function readJson(file) {
  try {
    const data = JSON.parse(fs.readFileSync(file, "utf8"));
    return data && typeof data === "object" && !Array.isArray(data) ? data : {};
  } catch (err) {
    if (err.code !== "ENOENT") console.warn("[teamsty] Ignoring unreadable plugin data file.");
    return {};
  }
}

function createJsonStorage(file) {
  let data = null;
  const load = () => (data ??= readJson(file));
  return {
    get(key, fallback) {
      const value = load()[key];
      return value === undefined ? fallback : structuredClone(value);
    },
    set(key, value) {
      const next = { ...load(), [key]: JSON.parse(JSON.stringify(value)) };
      writeAtomic(file, next);
      data = next;
    },
    delete(key) {
      const next = { ...load() };
      delete next[key];
      writeAtomic(file, next);
      data = next;
    },
    keys: () => Object.keys(load()),
  };
}

function createSecrets(file, safeStorage) {
  const store = createJsonStorage(file);
  const check = () => {
    if (!safeStorage?.isEncryptionAvailable?.()) throw fail("secrets-unavailable", "Encryption is not available");
  };
  return {
    get(key) {
      check();
      const value = store.get(key);
      return typeof value === "string" ? safeStorage.decryptString(Buffer.from(value, "base64")) : undefined;
    },
    set(key, value) {
      check();
      store.set(key, safeStorage.encryptString(String(value)).toString("base64"));
    },
    delete(key) {
      check();
      store.delete(key);
    },
  };
}

function profileKey(profileId) {
  if (profileId == null) return "default";
  const id = String(profileId);
  return SAFE_PROFILE.test(id) ? id : `p-${crypto.createHash("sha256").update(id).digest("hex").slice(0, 12)}`;
}

function pluginPaths(dataDir, id) {
  const base = path.join(dataDir, id);
  return {
    storage: path.join(base, "storage.json"),
    secrets: path.join(base, "secrets.json"),
    cacheDir: path.join(base, "cache"),
    profile(profileId) {
      const dir = path.join(base, "profiles", profileKey(profileId));
      return { storage: path.join(dir, "storage.json"), secrets: path.join(dir, "secrets.json") };
    },
  };
}

module.exports = { createJsonStorage, createSecrets, profileKey, pluginPaths };
