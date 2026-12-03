'use strict';

const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { SCHEME, registerPrivileged, panelUrl, createSchemeHandler } = require('../../app/teamsty/main/pluginScheme');

describe('teamsty plugin scheme', () => {
  let tmp;
  let dir;
  let handle;

  beforeEach(() => {
    tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'teamsty-scheme-')));
    dir = path.join(tmp, 'plugins', 'decor');
    fs.mkdirSync(path.join(dir, 'lib'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'popup.html'), '<p>oi</p>');
    fs.writeFileSync(path.join(dir, 'lib', 'a b.js'), 'x()');
    fs.writeFileSync(path.join(dir, 'segredo.sqlite'), 'nada');
    fs.writeFileSync(path.join(tmp, 'plugins', 'fora.js'), 'y()');
    fs.symlinkSync(path.join(tmp, 'plugins', 'fora.js'), path.join(dir, 'atalho.js'));
    handle = createSchemeHandler({ panelDir: (id) => (id === 'decor' ? dir : null) });
  });
  afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

  const get = (url, method = 'GET') => handle({ url, method });

  it('registra o esquema como padrão e seguro', () => {
    const calls = [];
    registerPrivileged({ registerSchemesAsPrivileged: (list) => calls.push(list) });
    assert.deepEqual(calls, [[{ scheme: SCHEME, privileges: { standard: true, secure: true } }]]);
  });

  it('panelUrl aponta para o arquivo do painel', () => {
    assert.equal(panelUrl('decor', dir, path.join(dir, 'popup.html')), 'teamsty-plugin://decor/popup.html');
    assert.equal(panelUrl('decor', dir, path.join(dir, 'lib', 'a b.html')), 'teamsty-plugin://decor/lib/a%20b.html');
  });

  it('serve html com CSP e js com o tipo certo', async () => {
    const html = await get('teamsty-plugin://decor/popup.html?profile=p1');
    assert.equal(html.status, 200);
    assert.equal(await html.text(), '<p>oi</p>');
    assert.match(html.headers.get('content-type'), /^text\/html/);
    assert.match(html.headers.get('content-security-policy'), /script-src 'self'/);
    assert.match(html.headers.get('content-security-policy'), /connect-src 'none'/);
    const js = await get('teamsty-plugin://decor/lib/a%20b.js');
    assert.equal(js.status, 200);
    assert.match(js.headers.get('content-type'), /^text\/javascript/);
    assert.equal(js.headers.get('x-content-type-options'), 'nosniff');
  });

  it('recusa plugin sem painel, fora da pasta, tipo desconhecido e outro método', async () => {
    for (const url of [
      'teamsty-plugin://outro/popup.html',
      'teamsty-plugin://decor/../fora.js',
      'teamsty-plugin://decor/%2e%2e/fora.js',
      'teamsty-plugin://decor/atalho.js',
      'teamsty-plugin://decor/segredo.sqlite',
      'teamsty-plugin://decor/nao-existe.js',
      'teamsty-plugin://decor/',
      'teamsty-plugin://decor/%E0%A4%A.js',
      'https://decor/popup.html',
    ]) {
      assert.equal((await get(url)).status, 404, url);
    }
    assert.equal((await get('teamsty-plugin://decor/popup.html', 'POST')).status, 405);
  });
});

describe('teamsty plugin scheme hook', () => {
  it('o esquema é registrado antes do ready', () => {
    const source = fs.readFileSync(path.join(__dirname, '..', '..', 'app', 'index.js'), 'utf8');
    const hook = source.indexOf('teamstyRegisterSchemes(require("electron").protocol)');
    assert.ok(hook > 0);
    assert.ok(hook < source.indexOf('app.on("ready", handleAppReady)'));
  });

  it('falha ao registrar não derruba o app', () => {
    const { teamstyRegisterSchemes } = require('../../app/teamsty/main/hooks');
    const original = console.error;
    const logged = [];
    console.error = (...a) => logged.push(a.join(' '));
    try {
      teamstyRegisterSchemes({ registerSchemesAsPrivileged: () => { throw new TypeError('/home/fulano/x'); } });
    } finally {
      console.error = original;
    }
    assert.deepEqual(logged, ['[teamsty] register schemes failed (TypeError)']);
  });
});
