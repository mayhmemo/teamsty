// Finds plugins: the official ones shipped with the app and, only when
// developer mode passes `externalDir`, the user's own folder. An external
// folder can never take the place of an official plugin with the same id.
const fs = require("node:fs");
const path = require("node:path");
const { readManifest } = require("./manifest");

const TAKEN = "Já existe um plugin oficial com esse id";

function folders(dir) {
  try {
    return fs
      .readdirSync(dir, { withFileTypes: true })
      .filter((e) => e.isDirectory() && !e.name.startsWith("."))
      .map((e) => e.name)
      .sort();
  } catch {
    return [];
  }
}

function discoverPlugins({ officialDir, externalDir = null }) {
  const plugins = new Map();
  const ignored = [];
  for (const name of folders(officialDir)) {
    plugins.set(name, { source: "official", result: readManifest(path.join(officialDir, name)) });
  }
  if (externalDir) {
    for (const name of folders(externalDir)) {
      if (plugins.has(name)) ignored.push({ folder: name, reason: TAKEN });
      else plugins.set(name, { source: "external", result: readManifest(path.join(externalDir, name)) });
    }
  }
  return { plugins, ignored };
}

module.exports = { discoverPlugins };
