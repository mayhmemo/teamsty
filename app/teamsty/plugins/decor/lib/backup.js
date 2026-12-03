// Backup da chave local: JWK privada cifrada com AES-GCM, chave derivada da senha via PBKDF2.
// Permite levar a identidade para outro navegador sem o servidor saber de nada.
(function (root) {
  'use strict';

  /** Erro com mensagem para mostrar ao usuário. */
  function userError(text) {
    return Object.assign(new Error(text), { code: 'user' });
  }

  const FORMAT = 'teams-decor-key';
  const VERSION = 1;
  const ITERATIONS = 600_000;
  const MIN_ITERATIONS = 100_000;
  const MAX_ITERATIONS = 5_000_000;
  const MIN_PASSPHRASE = 8;
  const EC = { name: 'ECDSA', namedCurve: 'P-256' };

  const enc = new TextEncoder();
  const dec = new TextDecoder();

  function toB64(bytes) {
    let bin = '';
    for (const b of new Uint8Array(bytes)) bin += String.fromCharCode(b);
    return btoa(bin);
  }

  function fromB64(value) {
    return Uint8Array.from(atob(value), (c) => c.charCodeAt(0));
  }

  async function deriveKey(passphrase, salt, iterations) {
    const base = await crypto.subtle.importKey('raw', enc.encode(passphrase), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey(
      { name: 'PBKDF2', hash: 'SHA-256', salt, iterations },
      base,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt'],
    );
  }

  /** Devolve o conteúdo do arquivo de backup (JSON). */
  async function exportBackup(keyPair, passphrase) {
    if (typeof passphrase !== 'string' || passphrase.length < MIN_PASSPHRASE) {
      throw userError(`A senha precisa ter pelo menos ${MIN_PASSPHRASE} caracteres.`);
    }
    if (!keyPair.privateKey.extractable) {
      throw userError('Esta chave foi criada numa versão antiga e não pode ser exportada.');
    }
    const { kty, crv, x, y, d } = await crypto.subtle.exportKey('jwk', keyPair.privateKey);
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const aes = await deriveKey(passphrase, salt, ITERATIONS);
    const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, aes, enc.encode(JSON.stringify({ kty, crv, x, y, d })));
    return JSON.stringify(
      {
        format: FORMAT,
        v: VERSION,
        kdf: { name: 'PBKDF2', hash: 'SHA-256', iterations: ITERATIONS, salt: toB64(salt) },
        cipher: { name: 'AES-GCM', iv: toB64(iv) },
        data: toB64(data),
      },
      null,
      2,
    );
  }

  function parse(text) {
    let file;
    try {
      file = JSON.parse(text);
    } catch {
      file = null;
    }
    const it = file?.kdf?.iterations;
    const valid =
      file?.format === FORMAT &&
      file.v === VERSION &&
      Number.isSafeInteger(it) &&
      it >= MIN_ITERATIONS &&
      it <= MAX_ITERATIONS &&
      typeof file.kdf.salt === 'string' &&
      typeof file.cipher?.iv === 'string' &&
      typeof file.data === 'string';
    if (!valid) throw userError('Arquivo inválido: não é um backup do Teams Decor.');
    try {
      return { iterations: it, salt: fromB64(file.kdf.salt), iv: fromB64(file.cipher.iv), data: fromB64(file.data) };
    } catch {
      throw userError('Arquivo inválido: não é um backup do Teams Decor.');
    }
  }

  /** Devolve { privateKey, publicKey }. A privada continua exportável para novos backups. */
  async function importBackup(text, passphrase) {
    const { iterations, salt, iv, data } = parse(text);
    const aes = await deriveKey(passphrase ?? '', salt, iterations);
    let jwk;
    try {
      jwk = JSON.parse(dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, aes, data)));
    } catch {
      throw userError('Senha incorreta ou arquivo corrompido.');
    }
    const { kty, crv, x, y, d } = jwk;
    const privateKey = await crypto.subtle.importKey('jwk', { kty, crv, x, y, d, ext: true }, EC, true, ['sign']);
    const publicKey = await crypto.subtle.importKey('jwk', { kty, crv, x, y, ext: true }, EC, true, ['verify']);
    return { privateKey, publicKey };
  }

  const api = { exportBackup, importBackup };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.TeamsDecorBackup = api;
})(globalThis);
