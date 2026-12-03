// Extração do ID do usuário a partir do DOM do Teams e hash para anonimização.
// Carregado como script clássico (content script / background) e via require() nos testes.
(function (root) {
  'use strict';

  const HASH_NAMESPACE = 'teams-decor:v1:';
  const PREFIX_LENGTH = 4;
  const ORGID_RE = /8:orgid:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i;

  function safeDecode(value) {
    try {
      return decodeURIComponent(value);
    } catch {
      return value.replace(/%3A/gi, ':');
    }
  }

  /** Devolve o GUID (minúsculo) de um `8:orgid:<GUID>` presente na string, ou null. */
  function extractUserId(value) {
    if (!value || typeof value !== 'string') return null;
    const match = ORGID_RE.exec(value) || ORGID_RE.exec(safeDecode(value));
    return match ? match[1].toLowerCase() : null;
  }

  /** SHA-256 hex de "teams-decor:v1:<guid>". O GUID em texto puro nunca sai do navegador. */
  async function hashUserId(guid) {
    const data = new TextEncoder().encode(HASH_NAMESPACE + guid.toLowerCase());
    const digest = await crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
  }

  function prefixOf(hash) {
    return hash.slice(0, PREFIX_LENGTH);
  }

  const api = { extractUserId, hashUserId, prefixOf, PREFIX_LENGTH };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.TeamsDecorIds = api;
})(globalThis);
