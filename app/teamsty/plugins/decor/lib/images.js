// Identificação do formato de imagem pelos bytes (não pela extensão nem pelo Content-Type).
// Usado pelo background ao baixar decorações do servidor e pelos testes dos catálogos.
(function (root) {
  'use strict';

  // O D1 aceita até 2 000 000 bytes por linha; sobra margem para nome, hash e demais colunas.
  const MAX_BYTES = 1_900_000;
  const MAX_LABEL = '1,9 MB';
  const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

  function startsWith(bytes, sig) {
    return sig.every((b, i) => bytes[i] === b);
  }

  function ascii(bytes, start, end) {
    return String.fromCharCode(...bytes.subarray(start, end));
  }

  /** Devolve o MIME type (png, apng, webp, gif, jpeg, svg) ou null. `bytes` é um Uint8Array. */
  function detectImageType(bytes) {
    if (!bytes || bytes.length < 12) return null;
    if (startsWith(bytes, PNG)) return 'image/png'; // APNG também começa assim
    if (ascii(bytes, 0, 4) === 'RIFF' && ascii(bytes, 8, 12) === 'WEBP') return 'image/webp';
    if (['GIF87a', 'GIF89a'].includes(ascii(bytes, 0, 6))) return 'image/gif';
    if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
    const head = new TextDecoder().decode(bytes.subarray(0, 1024));
    if (/^\s*(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)*<svg[\s>]/i.test(head)) return 'image/svg+xml';
    return null;
  }

  /** Extensões aceitas no catálogo e o MIME que os bytes precisam ter. */
  const EXTENSIONS = {
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.apng': 'image/png',
    '.webp': 'image/webp',
    '.gif': 'image/gif',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
  };

  const api = { detectImageType, EXTENSIONS, MAX_BYTES, MAX_LABEL };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.TeamsDecorImages = api;
})(globalThis);
