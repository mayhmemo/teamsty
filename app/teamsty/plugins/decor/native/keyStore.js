// Par de chaves do Decor nos segredos do perfil (cifrados pelo Teamsty). Guarda JWK e importa de
// volta com a privada exportável, para o backup por senha continuar funcionando.
"use strict";

const ALGO = { name: "ECDSA", namedCurve: "P-256" };
const SLOT = "keyPair";

function createKeyStore(secrets) {
  return {
    async load() {
      const text = secrets.get(SLOT);
      if (typeof text !== "string") return null;
      const { privateJwk, publicJwk } = JSON.parse(text);
      const [privateKey, publicKey] = await Promise.all([
        crypto.subtle.importKey("jwk", privateJwk, ALGO, true, ["sign"]),
        crypto.subtle.importKey("jwk", publicJwk, ALGO, true, ["verify"]),
      ]);
      return { privateKey, publicKey };
    },
    async save(pair) {
      const [privateJwk, publicJwk] = await Promise.all([
        crypto.subtle.exportKey("jwk", pair.privateKey),
        crypto.subtle.exportKey("jwk", pair.publicKey),
      ]);
      secrets.set(SLOT, JSON.stringify({ privateJwk, publicJwk }));
    },
  };
}

module.exports = { createKeyStore };
