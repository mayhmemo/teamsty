// Núcleo do background: chave, assinatura e consultas à API com cache. Não conhece o ambiente:
// armazenamento, rede, relógio e aviso às páginas são injetados. Usado pela extensão
// (background.js) e pelo plugin Decor do Teamsty (native.js).
(function (root) {
  'use strict';

  const hasModule = typeof module !== 'undefined' && module.exports;
  const dep = (file, name) => (hasModule ? require(file) : root[name]);
  const { hashUserId, prefixOf } = dep('./ids.js', 'TeamsDecorIds');
  const { buildPayload, generateKeyPair, sign, exportPublicJwk } = dep('./signing.js', 'TeamsDecorSigning');
  const { exportBackup, importBackup } = dep('./backup.js', 'TeamsDecorBackup');
  const { normalizeApiBase } = dep('./server.js', 'TeamsDecorServer');
  const { detectImageType, MAX_BYTES: MAX_IMAGE_BYTES } = dep('./images.js', 'TeamsDecorImages');
  const { createCatalogCache } = dep('./catalog-cache.js', 'TeamsDecorCatalogCache');

  // Menor que o intervalo de atualização das abas (5 min), para a reconsulta chegar ao servidor.
  const CACHE_TTL_MS = 4 * 60_000;
  const MAX_PREFIXES_PER_REQUEST = 50;
  const PREFIX_RE = /^[0-9a-f]{4}$/;
  const GUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

  // Abas usam o cache; o popup sempre busca na hora. Id desconhecido força atualização (máx. 1/min).
  const SERVER_CATALOG_TTL_MS = 5 * 60_000;
  const SERVER_CATALOG_FORCE_MIN_MS = 60_000;
  const MAX_SERVER_DECORATIONS = 200;
  const SERVER_ID_RE = /^[a-z0-9][a-z0-9-]{0,39}$/;
  const SERVER_URL_RE = /^\/decorations\/[A-Za-z0-9._%-]+$/;

  const NOT_CONFIGURED = 'Servidor não configurado. Defina o endereço nas opções (chave e servidor).';
  const MAX_SERVER_ERROR = 200;
  const KEY_MISMATCH =
    'Seu usuário foi registrado com outra chave (de outra instalação ou navegador). ' +
    'Importe o backup da chave original em Opções, ou mande ao admin o "código do usuário" que está em Opções para ele liberar.';

  /** Erro com mensagem para mostrar ao usuário (o Teamsty só repassa estes). */
  function userError(text) {
    return Object.assign(new Error(text), { code: 'user' });
  }

  /** Mantém só entradas bem formadas: o catálogo vem de um servidor que o usuário escolheu, mas não é confiável. */
  function sanitizeServerCatalog(list) {
    if (!Array.isArray(list)) return [];
    return list
      .filter(
        (d) =>
          d &&
          SERVER_ID_RE.test(d.id) &&
          typeof d.name === 'string' &&
          d.name.trim() &&
          typeof d.url === 'string' &&
          SERVER_URL_RE.test(d.url) &&
          !d.url.includes('..'),
      )
      .slice(0, MAX_SERVER_DECORATIONS)
      .map((d) => ({ id: d.id, name: d.name.trim().slice(0, 40), url: d.url }));
  }

  /** Impressão digital curta da chave pública, para conferir que dois navegadores usam a mesma. */
  async function fingerprint(publicKey) {
    const { x, y } = await exportPublicJwk(publicKey);
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(x + y)));
    const hex = Array.from(digest.slice(0, 6), (b) => b.toString(16).padStart(2, '0')).join('');
    return hex.match(/.{4}/g).join('-');
  }

  function bytesToBase64(bytes) {
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(bin);
  }

  function requireGuid(guid) {
    if (!GUID_RE.test(guid ?? '')) throw userError('Não foi possível identificar seu usuário no Teams.');
    return guid;
  }

  /**
   * Uma identidade = uma chave local + o hash do próprio usuário + como achar o GUID logado.
   * A extensão tem uma; o Teamsty tem uma por perfil.
   *   keyStore: { load() -> {privateKey, publicKey} | null, save(pair) }
   *   ownHash:  { get(), set(hash) }
   *   findGuid: () -> guid | null
   */
  function createIdentity({ keyStore, ownHash, findGuid }) {
    let keyPairPromise = null;
    return {
      ownHash,
      findGuid,
      /** A privada é exportável só para permitir o backup cifrado por senha. */
      getKeyPair() {
        keyPairPromise ??= (async () => {
          const existing = await keyStore.load();
          if (existing) return existing;
          const pair = await generateKeyPair(true);
          await keyStore.save(pair);
          return pair;
        })().catch((err) => {
          keyPairPromise = null;
          throw err;
        });
        return keyPairPromise;
      },
      async hasKeyPair() {
        return Boolean(await keyStore.load());
      },
      async replaceKeyPair(pair) {
        await keyStore.save(pair);
        keyPairPromise = Promise.resolve(pair);
      },
    };
  }

  /**
   * deps:
   *   fetch(url, init), defaultApiBase, now()
   *   settings: { get(key), set(key, value), remove(key) }        (global: apiBase)
   *   session:  { get(keys[]) -> obj, set(obj), remove(key), clear() }  (cache de prefixos e catálogo)
   *   images:   { get(key) -> dataUrl | null, put(key, dataUrl) }  (cache persistente; a limpeza é do ambiente)
   *   notifyChanged(): avisa as páginas para consultar de novo
   */
  function createDecorService({ fetch, defaultApiBase = '', now, settings, session, images, notifyChanged }) {
    async function getApiBase() {
      return (await settings.get('apiBase')) || defaultApiBase;
    }

    async function request(base, path, init) {
      let res;
      try {
        res = await fetch(base + path, { cache: 'no-store', ...init });
      } catch {
        throw userError(`Não foi possível conectar a ${base}.`);
      }
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        // O texto vem de um servidor que o usuário escolheu: só string, e curta.
        const text = typeof body.error === 'string' && body.error.trim() ? body.error.slice(0, MAX_SERVER_ERROR) : `HTTP ${res.status}`;
        const err = userError(text);
        err.status = res.status;
        throw err;
      }
      return body;
    }

    async function api(path, init) {
      const base = await getApiBase();
      if (!base) throw userError(NOT_CONFIGURED);
      return request(base, path, init);
    }

    /** PUT/DELETE assinados: 403 quer dizer que a chave registrada no servidor não é a desta instalação. */
    async function signedApi(path, init) {
      try {
        return await api(path, init);
      } catch (err) {
        if (err.status === 403) throw userError(KEY_MISMATCH);
        throw err;
      }
    }

    async function checkServer(base) {
      const info = await request(base, '/health');
      if (info.service !== 'teams-decor') throw userError(`${base} respondeu, mas não é um servidor Teams Decor.`);
    }

    /** Busca por prefixo (k-anônimo). Devolve { hash: decorationId } dos buckets pedidos. */
    async function lookup(prefixes) {
      const unique = [...new Set(prefixes)].filter((p) => PREFIX_RE.test(p));
      const at = now();
      const cached = await session.get(unique.map((p) => 'p:' + p));
      const result = {};
      const missing = [];
      for (const p of unique) {
        const entry = cached['p:' + p];
        if (entry && at - entry.at < CACHE_TTL_MS) Object.assign(result, entry.data);
        else missing.push(p);
      }

      for (let i = 0; i < missing.length; i += MAX_PREFIXES_PER_REQUEST) {
        const chunk = missing.slice(i, i + MAX_PREFIXES_PER_REQUEST);
        const { decorations } = await api(`/decorations?p=${chunk.join(',')}`);
        const byPrefix = Object.fromEntries(chunk.map((p) => [p, {}]));
        for (const [hash, deco] of Object.entries(decorations ?? {})) {
          const bucket = byPrefix[prefixOf(hash)];
          if (bucket) bucket[hash] = deco;
        }
        await session.set(Object.fromEntries(chunk.map((p) => ['p:' + p, { at, data: byPrefix[p] }])));
        Object.assign(result, decorations);
      }
      return result;
    }

    async function signedBody(identity, action, guid, decorationId) {
      const userHash = await hashUserId(guid);
      const keys = await identity.getKeyPair();
      const ts = now();
      const sig = await sign(keys.privateKey, buildPayload(action, userHash, decorationId, ts));
      return { userHash, ts, sig, keys };
    }

    async function invalidate(userHash) {
      await session.remove('p:' + prefixOf(userHash));
      await notifyChanged();
    }

    /** Um cache por servidor (o usuário pode trocar de servidor nas opções). */
    const catalogCaches = new Map();
    function catalogCacheFor(base) {
      if (!catalogCaches.has(base)) {
        const key = 'catalog:' + base;
        catalogCaches.set(
          base,
          createCatalogCache({
            fetchList: async () => sanitizeServerCatalog((await request(base, '/catalog')).decorations),
            load: async () => (await session.get([key]))[key],
            save: (value) => session.set({ [key]: value }),
            now,
            ttlMs: SERVER_CATALOG_TTL_MS,
            forceMinIntervalMs: SERVER_CATALOG_FORCE_MIN_MS,
          }),
        );
      }
      return catalogCaches.get(base);
    }

    /**
     * Baixa a imagem e devolve um data: URL. A CSP do Teams bloquearia a imagem vinda do domínio
     * do servidor, mas aceita data:. O formato é conferido pelos bytes, não pelo Content-Type.
     * A chave do cache é base + URL, e a URL leva o hash do conteúdo.
     */
    async function serverImage(base, item) {
      const key = base + item.url;
      const cached = await Promise.resolve()
        .then(() => images.get(key))
        .catch(() => null);
      if (cached) return cached;

      let res;
      try {
        res = await fetch(base + item.url);
      } catch {
        throw userError(`Não foi possível conectar a ${base}.`);
      }
      if (!res.ok) throw userError(`Imagem indisponível (HTTP ${res.status}).`);
      if (Number(res.headers.get('content-length')) > MAX_IMAGE_BYTES) throw userError('Imagem grande demais.');
      const bytes = new Uint8Array(await res.arrayBuffer());
      if (bytes.length > MAX_IMAGE_BYTES) throw userError('Imagem grande demais.');
      const mime = detectImageType(bytes);
      if (!mime) throw userError('O arquivo não é uma imagem suportada.');
      const dataUrl = `data:${mime};base64,${bytesToBase64(bytes)}`;
      try {
        await images.put(key, dataUrl);
      } catch {
        // cache cheio ou indisponível: segue sem cache
      }
      return dataUrl;
    }

    /** Guarda o hash do próprio usuário (nunca o GUID) para mostrar o "código do usuário". */
    async function guidOf(identity, msg) {
      return requireGuid(msg?.guid ?? (await identity.findGuid()));
    }

    const handlers = {
      /** `fresh`: o popup pede a lista atual do servidor (cai no cache só se o servidor falhar). */
      async serverCatalog({ fresh = false } = {}) {
        const base = await getApiBase();
        if (!base) return { decorations: [] };
        return { decorations: await catalogCacheFor(base).get({ force: Boolean(fresh) }) };
      },

      /** `knownUrl`: a aba já tem a imagem desta URL; se não mudou, responde só { unchanged: true }. */
      async decorationImage({ id, knownUrl } = {}) {
        const base = await getApiBase();
        if (!base) throw userError(NOT_CONFIGURED);
        const item = await catalogCacheFor(base).find(String(id ?? ''));
        if (!item) throw userError('Decoração desconhecida neste servidor.');
        const url = base + item.url;
        if (knownUrl && knownUrl === url) return { unchanged: true };
        return { url, dataUrl: await serverImage(base, item) };
      },

      async getServer() {
        const apiBase = await settings.get('apiBase');
        return { apiBase: apiBase || defaultApiBase, custom: Boolean(apiBase), defaultApiBase };
      },

      /** Valida, testa e salva. `apiBase` vazio volta para o padrão do build. */
      async setServer({ apiBase } = {}) {
        const custom = String(apiBase ?? '').trim() ? normalizeApiBase(apiBase) : '';
        const effective = custom || defaultApiBase;
        if (effective) await checkServer(effective);
        if (custom) await settings.set('apiBase', custom);
        else await settings.remove('apiBase');
        // Outro servidor, outros dados: descarta o cache e redesenha as páginas.
        await session.clear();
        catalogCaches.clear();
        await notifyChanged();
        return { apiBase: effective };
      },

      async keyInfo(_msg, identity) {
        if (!(await identity.hasKeyPair())) return { exists: false };
        const keys = await identity.getKeyPair();
        return { exists: true, exportable: keys.privateKey.extractable, fingerprint: await fingerprint(keys.publicKey) };
      },

      async exportKey({ passphrase } = {}, identity) {
        return { backup: await exportBackup(await identity.getKeyPair(), passphrase) };
      },

      async importKey({ backup, passphrase } = {}, identity) {
        const pair = await importBackup(String(backup ?? ''), passphrase);
        await identity.replaceKeyPair(pair);
        await notifyChanged();
        return { fingerprint: await fingerprint(pair.publicKey) };
      },

      async lookup({ prefixes } = {}) {
        return { decorations: await lookup(Array.isArray(prefixes) ? prefixes : []) };
      },

      async userCode(_msg, identity) {
        const guid = await identity.findGuid();
        if (GUID_RE.test(guid ?? '')) await identity.ownHash.set(await hashUserId(guid));
        const code = await identity.ownHash.get();
        return { code: code ?? null, live: GUID_RE.test(guid ?? '') };
      },

      async getMine(msg, identity) {
        const hash = await hashUserId(await guidOf(identity, msg));
        await identity.ownHash.set(hash);
        await session.remove('p:' + prefixOf(hash));
        const decorations = await lookup([prefixOf(hash)]);
        return { decorationId: decorations[hash] ?? null };
      },

      async setDecoration(msg, identity) {
        const { userHash, ts, sig, keys } = await signedBody(identity, 'set', await guidOf(identity, msg), msg.decorationId);
        const pubKey = await exportPublicJwk(keys.publicKey);
        await identity.ownHash.set(userHash);
        await signedApi('/decoration', {
          method: 'PUT',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ userHash, decorationId: msg.decorationId, ts, sig, pubKey }),
        });
        await invalidate(userHash);
        return {};
      },

      async removeDecoration(msg, identity) {
        const { userHash, ts, sig } = await signedBody(identity, 'delete', await guidOf(identity, msg), '');
        await signedApi('/decoration', {
          method: 'DELETE',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ userHash, ts, sig }),
        });
        await invalidate(userHash);
        return {};
      },
    };

    return {
      types: Object.keys(handlers),
      async handle(type, msg, identity) {
        if (!Object.hasOwn(handlers, type)) throw userError('Ação desconhecida.');
        return handlers[type](msg ?? {}, identity);
      },
    };
  }

  const api = { createDecorService, createIdentity, sanitizeServerCatalog, fingerprint, userError };
  if (hasModule) module.exports = api;
  else root.TeamsDecorService = api;
})(globalThis);
