// Cache em disco das imagens do servidor (data: URLs). Um arquivo por imagem, com o nome pelo
// hash da chave, e um índice { hash: { size, at } } para a limpeza LRU do lib/image-cache.js.
"use strict";

const crypto = require("node:crypto");
const fs = require("node:fs/promises");
const path = require("node:path");
const { pickEvictions, DEFAULT_LIMITS } = require("../lib/image-cache.js");

function createImageStore(dir, { limits = DEFAULT_LIMITS, now = Date.now } = {}) {
  const imagesDir = path.join(dir, "images");
  const indexFile = path.join(dir, "images.json");
  const fileOf = (name) => path.join(imagesDir, `${name}.txt`);
  const nameOf = (key) => crypto.createHash("sha256").update(String(key)).digest("hex");

  let index = null;
  let queue = Promise.resolve();
  // Uma operação por vez: o índice é lido e gravado inteiro.
  const serial = (fn) => {
    const next = queue.then(fn);
    queue = next.catch(() => {});
    return next;
  };

  async function loadIndex() {
    if (index) return index;
    try {
      const data = JSON.parse(await fs.readFile(indexFile, "utf8"));
      index = data && typeof data === "object" && !Array.isArray(data) ? data : {};
    } catch {
      index = {};
    }
    return index;
  }

  async function saveIndex() {
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(`${indexFile}.tmp`, JSON.stringify(index));
    await fs.rename(`${indexFile}.tmp`, indexFile);
  }

  return {
    get: (key) => serial(async () => {
      const name = nameOf(key);
      const meta = (await loadIndex())[name];
      if (!meta) return null;
      let dataUrl;
      try {
        dataUrl = await fs.readFile(fileOf(name), "utf8");
      } catch {
        delete index[name];
        await saveIndex();
        return null;
      }
      index[name] = { size: meta.size, at: now() };
      await saveIndex();
      return dataUrl;
    }),

    put: (key, dataUrl) => serial(async () => {
      const name = nameOf(key);
      await loadIndex();
      await fs.mkdir(imagesDir, { recursive: true });
      await fs.writeFile(fileOf(name), dataUrl);
      index[name] = { size: dataUrl.length, at: now() };
      const victims = pickEvictions(
        Object.entries(index).map(([k, m]) => ({ key: k, size: Number(m?.size) || 0, at: Number(m?.at) || 0 })),
        { ...limits, keep: name },
      );
      for (const victim of victims) {
        delete index[victim];
        await fs.rm(fileOf(victim), { force: true });
      }
      await saveIndex();
    }),
  };
}

module.exports = { createImageStore };
