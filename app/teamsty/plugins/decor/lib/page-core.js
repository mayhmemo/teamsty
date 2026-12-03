// Núcleo do content script: detecta avatares no Teams e sobrepõe a decoração escolhida pelo usuário.
// Não conhece o ambiente: a conversa com o background, as URLs das decorações embutidas e o aviso
// de mudança são injetados. Usado pela extensão (content.js) e pelo plugin Decor do Teamsty (page.js).
//
// DOM validado no Teams web (nov/2026): todo avatar de pessoa é um `.fui-Avatar` (Fluent UI v9)
// com um <img> cujo src contém `8:orgid:<GUID>`. O DOM muda com frequência; revalide quando quebrar.
(function (root) {
  'use strict';

  const hasModule = typeof module !== 'undefined' && module.exports;
  const dep = (file, name) => (hasModule ? require(file) : root[name]);
  const { extractUserId, hashUserId, prefixOf } = dep('./ids.js', 'TeamsDecorIds');
  const { createImageMemo } = dep('./image-memo.js', 'TeamsDecorImageMemo');

  const OVERLAY_CLASS = 'teams-decor-overlay';
  const HOST_CLASS = 'teams-decor-host';
  const AVATAR_SELECTOR = '.fui-Avatar';
  const LOOKUP_DEBOUNCE_MS = 100;
  /** Reconsulta os prefixos visíveis periodicamente: o Teams fica aberto por horas. */
  const REFRESH_MS = 5 * 60_000;
  const REFRESH_CHECK_MS = 60_000;

  /**
   * deps:
   *   document, MutationObserver
   *   call(type, msg) -> Promise<payload>   (rejeita em erro)
   *   builtin: Map<id, url>                  (decorações embutidas)
   *   onChanged(fn) -> cancelar              (decoração/servidor mudou: consultar de novo)
   *   opcionais: now, setTimeout, clearTimeout, setInterval, clearInterval,
   *              requestAnimationFrame, getComputedStyle
   */
  function createDecorPage(deps) {
    const { document, MutationObserver, call, builtin, onChanged } = deps;
    const now = deps.now ?? Date.now;
    const setTimeout = deps.setTimeout ?? root.setTimeout.bind(root);
    const clearTimeout = deps.clearTimeout ?? root.clearTimeout.bind(root);
    const setInterval = deps.setInterval ?? root.setInterval.bind(root);
    const clearInterval = deps.clearInterval ?? root.clearInterval.bind(root);
    const requestAnimationFrame = deps.requestAnimationFrame ?? root.requestAnimationFrame.bind(root);
    const getComputedStyle = deps.getComputedStyle ?? root.getComputedStyle.bind(root);

    let stopped = false;

    /**
     * Imagens das decorações do servidor (data: URLs). Revalida a cada REFRESH_MS: pega imagem
     * substituída no /admin e tenta de novo o que falhou (ex.: decoração recém-enviada).
     */
    const serverImages = createImageMemo({
      request: (id, knownUrl) => call('decorationImage', { id, knownUrl }),
      now,
      staleMs: REFRESH_MS,
      onUpdate: () => renderAll(),
    });
    /** host do avatar -> hash do usuário */
    const tracked = new Map();
    const hashCache = new Map();
    /** hash -> decorationId (só para prefixos já carregados) */
    const decoByHash = new Map();
    /** prefixo -> quando foi carregado */
    const loadedPrefixes = new Map();
    const pendingPrefixes = new Set();
    let lookupTimer = null;

    // ---------- identificação ----------

    const isOverlay = (el) => el.classList?.contains(OVERLAY_CLASS);
    const childImg = (host) => [...host.children].find((c) => c.tagName === 'IMG' && !isOverlay(c)) ?? null;
    const overlayOf = (host) => [...host.children].find(isOverlay) ?? null;

    /**
     * GUID do dono do avatar: o src da foto (`.../profilepicturev2/8:orgid:<GUID>`) ou, como reserva,
     * o `data-person-mri` do wrapper imediato (`[data-tid="PersonaAvatar"]`). Não sobe mais que isso:
     * containers de lista também carregam orgids em atributos e atribuiriam o GUID errado.
     */
    function guidForAvatar(host) {
      const fromImg = extractUserId(childImg(host)?.getAttribute('src'));
      if (fromImg) return fromImg;
      for (let el = host.parentElement, i = 0; el && i < 2; el = el.parentElement, i++) {
        const guid = extractUserId(el.getAttribute('data-person-mri'));
        if (guid) return guid;
      }
      return null;
    }

    async function hashFor(guid) {
      let hash = hashCache.get(guid);
      if (!hash) {
        hash = await hashUserId(guid);
        hashCache.set(guid, hash);
      }
      return hash;
    }

    /**
     * GUID do usuário logado, pelo avatar do "me control" no topo da página.
     * Não lê o armazenamento da página: além de desnecessário, varrer dados de sessão de um site da
     * Microsoft é um padrão que antivírus associam a roubo de sessão (alerta do Defender na 0.2.2).
     */
    function findOwnGuid() {
      const me = document.querySelector('[data-tid="me-control-avatar"]');
      return (me && guidForAvatar(me)) || null;
    }

    // ---------- renderização ----------

    /** URL da imagem: embutida ou baixada do servidor (assíncrono, redesenha ao chegar). */
    function imageFor(decoId) {
      if (builtin.has(decoId)) return builtin.get(decoId);
      return serverImages.get(decoId);
    }

    function render(host, hash) {
      if (stopped) return;
      const decoId = decoByHash.get(hash);
      const url = decoId ? imageFor(decoId) : null;
      let overlay = overlayOf(host);
      if (!url) {
        overlay?.remove();
        return;
      }
      if (!overlay) {
        if (getComputedStyle(host).position === 'static') host.classList.add(HOST_CLASS);
        overlay = document.createElement('img');
        overlay.className = OVERLAY_CLASS;
        overlay.alt = '';
        overlay.setAttribute('aria-hidden', 'true');
        host.appendChild(overlay);
      }
      if (overlay.getAttribute('src') !== url) overlay.src = url;
    }

    function renderAll() {
      for (const [host, hash] of tracked) {
        if (!host.isConnected) tracked.delete(host);
        else if (loadedPrefixes.has(prefixOf(hash))) render(host, hash);
      }
    }

    // ---------- consulta ----------

    /** `force` reconsulta um prefixo já carregado (usado pela atualização periódica). */
    function requestPrefix(prefix, force = false) {
      if (stopped || (!force && loadedPrefixes.has(prefix)) || pendingPrefixes.has(prefix)) return;
      pendingPrefixes.add(prefix);
      clearTimeout(lookupTimer);
      lookupTimer = setTimeout(flushLookups, LOOKUP_DEBOUNCE_MS);
    }

    async function flushLookups() {
      lookupTimer = null;
      const prefixes = [...pendingPrefixes];
      pendingPrefixes.clear();
      if (prefixes.length === 0) return;
      let res;
      try {
        res = await call('lookup', { prefixes });
      } catch {
        return; // background indisponível ou servidor fora do ar
      }
      if (stopped || !res?.decorations) return;
      const at = now();
      const answered = new Set(prefixes);
      for (const p of prefixes) loadedPrefixes.set(p, at);
      // A resposta traz o bucket inteiro: o que sumiu dele foi removido no servidor.
      for (const hash of decoByHash.keys()) if (answered.has(prefixOf(hash))) decoByHash.delete(hash);
      for (const [hash, deco] of Object.entries(res.decorations)) decoByHash.set(hash, deco);
      renderAll();
    }

    function refreshStalePrefixes() {
      if (document.hidden) return;
      const at = now();
      const visible = new Set();
      for (const [host, hash] of tracked) if (host.isConnected) visible.add(prefixOf(hash));
      for (const p of visible) {
        const loadedAt = loadedPrefixes.get(p);
        if (loadedAt !== undefined && at - loadedAt >= REFRESH_MS) requestPrefix(p, true);
      }
    }

    async function processAvatar(host) {
      if (isOverlay(host)) return;
      const guid = guidForAvatar(host);
      if (!guid) {
        if (tracked.delete(host)) overlayOf(host)?.remove();
        return;
      }
      const hash = await hashFor(guid);
      if (stopped) return;
      tracked.set(host, hash);
      const prefix = prefixOf(hash);
      if (loadedPrefixes.has(prefix)) render(host, hash);
      else requestPrefix(prefix);
    }

    /** `node` pode ser um nó adicionado ou um <img> cujo src mudou (listas virtualizadas reciclam nós). */
    function scan(node) {
      if (node?.nodeType !== 1) return;
      const own = node.closest(AVATAR_SELECTOR);
      if (own) processAvatar(own);
      for (const host of node.querySelectorAll(AVATAR_SELECTOR)) processAvatar(host);
    }

    // ---------- observação do DOM ----------

    const dirty = new Set();
    let scheduled = false;

    function schedule(node) {
      dirty.add(node);
      if (scheduled) return;
      scheduled = true;
      requestAnimationFrame(() => {
        scheduled = false;
        const nodes = [...dirty];
        dirty.clear();
        if (!stopped) for (const n of nodes) if (n.isConnected) scan(n);
      });
    }

    const observer = new MutationObserver((mutations) => {
      for (const m of mutations) {
        if (m.type === 'attributes') {
          if (!isOverlay(m.target)) schedule(m.target);
          continue;
        }
        for (const node of m.addedNodes) {
          if (node.nodeType === 1 && !isOverlay(node)) schedule(node);
        }
      }
    });

    /** Decoração ou servidor mudou: descarta o que sabe e consulta de novo. */
    function refresh() {
      loadedPrefixes.clear();
      decoByHash.clear();
      serverImages.clear(); // pode ter trocado de servidor
      for (const hash of new Set(tracked.values())) requestPrefix(prefixOf(hash));
    }

    let refreshTimer = null;
    let offChanged = null;

    function start() {
      observer.observe(document.documentElement, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['src'],
      });
      offChanged = onChanged(refresh);
      scan(document.documentElement);
      refreshTimer = setInterval(refreshStalePrefixes, REFRESH_CHECK_MS);
      document.addEventListener('visibilitychange', refreshStalePrefixes);
    }

    /** Para tudo e tira as decorações da página (o Teamsty desliga plugins sem recarregar). */
    function stop() {
      stopped = true;
      observer.disconnect();
      offChanged?.();
      clearInterval(refreshTimer);
      clearTimeout(lookupTimer);
      document.removeEventListener('visibilitychange', refreshStalePrefixes);
      for (const host of tracked.keys()) {
        overlayOf(host)?.remove();
        host.classList.remove(HOST_CLASS);
      }
      tracked.clear();
      dirty.clear();
    }

    return { start, stop, findOwnGuid, refresh };
  }

  const api = { createDecorPage };
  if (hasModule) module.exports = api;
  else root.TeamsDecorPageCore = api;
})(globalThis);
