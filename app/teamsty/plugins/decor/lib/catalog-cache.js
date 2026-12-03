// Cache do catálogo de decorações do servidor (usado pelo background).
// - get():               usa o cache enquanto estiver dentro do TTL.
// - get({ force: true }): sempre pergunta ao servidor (popup aberto pelo usuário); se falhar, usa o cache.
// - find(id):            se o id não está no cache (decoração recém-enviada), força uma atualização,
//                        no máximo uma vez por `forceMinIntervalMs`, para não martelar o servidor.
(function (root) {
  'use strict';

  function createCatalogCache({ fetchList, load, save, now, ttlMs, forceMinIntervalMs }) {
    let lastForced = -Infinity;

    async function get({ force = false } = {}) {
      const cached = await load();
      if (!force && cached && now() - cached.at < ttlMs) return cached.list;
      try {
        const list = await fetchList();
        await save({ at: now(), list });
        return list;
      } catch {
        return cached?.list ?? []; // servidor fora do ar ou sem /catalog
      }
    }

    async function find(id) {
      const item = (await get()).find((d) => d.id === id);
      if (item) return item;
      if (now() - lastForced < forceMinIntervalMs) return null;
      lastForced = now();
      return (await get({ force: true })).find((d) => d.id === id) ?? null;
    }

    return { get, find };
  }

  const api = { createCatalogCache };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.TeamsDecorCatalogCache = api;
})(globalThis);
