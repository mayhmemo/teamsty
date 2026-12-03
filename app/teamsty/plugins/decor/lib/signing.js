// Chave ECDSA P-256 e assinatura das requisições (modelo TOFU).
// O formato do payload precisa bater com worker/src/signature.js.
(function (root) {
  'use strict';

  const ALGO = { name: 'ECDSA', namedCurve: 'P-256' };
  const SIGN_ALGO = { name: 'ECDSA', hash: 'SHA-256' };

  function buildPayload(action, userHash, decorationId, ts) {
    return `teams-decor:v1|${action}|${userHash}|${decorationId}|${ts}`;
  }

  function toBase64Url(bytes) {
    let bin = '';
    for (const b of new Uint8Array(bytes)) bin += String.fromCharCode(b);
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  /** extractable=false na extensão: a chave privada não pode ser exportada. */
  function generateKeyPair(extractable = false) {
    return crypto.subtle.generateKey(ALGO, extractable, ['sign', 'verify']);
  }

  async function sign(privateKey, payload) {
    const sig = await crypto.subtle.sign(SIGN_ALGO, privateKey, new TextEncoder().encode(payload));
    return toBase64Url(sig);
  }

  async function exportPublicJwk(publicKey) {
    const { kty, crv, x, y } = await crypto.subtle.exportKey('jwk', publicKey);
    return { kty, crv, x, y };
  }

  const api = { buildPayload, generateKeyPair, sign, exportPublicJwk };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.TeamsDecorSigning = api;
})(globalThis);
