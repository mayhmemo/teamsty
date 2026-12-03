// Memória das imagens do servidor em cada aba do Teams (usado pelo content script).
// - Primeira vez: devolve null, pede ao background e avisa (onUpdate) quando chegar.
// - Depois de `staleMs`: revalida mandando a URL conhecida; o background responde "unchanged" (barato)
//   ou a imagem nova (substituída no /admin). Enquanto isso, continua mostrando a anterior.
// - Falha: tenta de novo depois de `staleMs` (antes ficava em branco até recarregar a página).
(function (root) {
  'use strict';

  function createImageMemo({ request, now, staleMs, onUpdate }) {
    const entries = new Map(); // id -> { url, dataUrl, at }
    const pending = new Set();

    function load(id) {
      if (pending.has(id)) return;
      pending.add(id);
      const prev = entries.get(id);
      const keepPrevious = () => entries.set(id, { url: prev?.url ?? null, dataUrl: prev?.dataUrl ?? null, at: now() });
      request(id, prev?.url ?? null)
        .then((res) => {
          if (res?.unchanged && prev) entries.set(id, { ...prev, at: now() });
          else if (res?.dataUrl) entries.set(id, { url: res.url, dataUrl: res.dataUrl, at: now() });
          else keepPrevious();
        }, keepPrevious)
        .finally(() => {
          pending.delete(id);
          onUpdate();
        });
    }

    return {
      get(id) {
        const entry = entries.get(id);
        if (!entry || now() - entry.at >= staleMs) load(id);
        return entry?.dataUrl ?? null;
      },
      clear() {
        entries.clear();
      },
    };
  }

  const api = { createImageMemo };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.TeamsDecorImageMemo = api;
})(globalThis);
