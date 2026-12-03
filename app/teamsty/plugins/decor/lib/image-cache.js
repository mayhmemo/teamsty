// Regra de limpeza do cache de imagens do servidor (IndexedDB do background).
// Remove primeiro as usadas há mais tempo (LRU) até caber nos limites de tamanho e de quantidade.
(function (root) {
  'use strict';

  /** Limites padrão: folgados para dezenas de decorações de ~1,9 MB (≈2,5 MB em base64). */
  const DEFAULT_LIMITS = { maxBytes: 150 * 1024 * 1024, maxEntries: 300 };

  /**
   * @param {{key: string, size: number, at: number}[]} metas  tamanho e último uso de cada entrada
   * @param {{maxBytes: number, maxEntries: number, keep?: string}} limits  `keep` nunca é removida
   * @returns {string[]} chaves a apagar, da mais antiga para a mais nova
   */
  function pickEvictions(metas, { maxBytes, maxEntries, keep } = DEFAULT_LIMITS) {
    let total = metas.reduce((sum, m) => sum + m.size, 0);
    let count = metas.length;
    const victims = [];
    const byAge = metas.filter((m) => m.key !== keep).sort((a, b) => a.at - b.at);
    for (const m of byAge) {
      if (total <= maxBytes && count <= maxEntries) break;
      victims.push(m.key);
      total -= m.size;
      count -= 1;
    }
    return victims;
  }

  const api = { pickEvictions, DEFAULT_LIMITS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.TeamsDecorImageCache = api;
})(globalThis);
