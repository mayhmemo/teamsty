// Validação do endereço do servidor configurado pelo usuário (página de opções).
(function (root) {
  'use strict';

  /** Erro com mensagem para mostrar ao usuário. */
  function userError(text) {
    return Object.assign(new Error(text), { code: 'user' });
  }

  const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

  /** Devolve a URL base normalizada (sem barra final) ou lança Error com mensagem para o usuário. */
  function normalizeApiBase(input) {
    let value = String(input ?? '').trim();
    if (!value) throw userError('Informe o endereço do servidor.');
    if (!/^[a-z][a-z0-9+.-]*:/i.test(value)) value = 'https://' + value;

    let url;
    try {
      url = new URL(value);
    } catch {
      throw userError('Endereço inválido.');
    }
    if (!url.hostname || /\s/.test(value)) throw userError('Endereço inválido.');
    if (url.protocol === 'http:' && !LOCAL_HOSTS.has(url.hostname)) {
      throw userError('Use https (http só é aceito para localhost).');
    }
    if (url.protocol !== 'https:' && url.protocol !== 'http:') throw userError('Use um endereço https.');
    if (url.username || url.password) throw userError('O endereço não pode conter usuário ou senha.');
    if (url.search || url.hash) throw userError('O endereço não pode ter "?" nem "#".');
    // Erro comum: esquecer o subdomínio da conta (nome.workers.dev em vez de nome.conta.workers.dev).
    if (/(^|\.)workers\.dev$/.test(url.hostname) && url.hostname.split('.').length < 4) {
      throw userError(
        'Endereços workers.dev têm o formato https://<nome-do-worker>.<sua-conta>.workers.dev. ' +
          'Copie o endereço que o "npm run deploy" mostra no final.',
      );
    }

    return url.origin + url.pathname.replace(/\/+$/, '');
  }

  const api = { normalizeApiBase };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.TeamsDecorServer = api;
})(globalThis);
