'use strict';

const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { readManifest, settingsDefaults, isValidSetting } = require('../../app/teamsty/main/plugins/manifest');

describe('teamsty plugin manifest', () => {
  let root;
  const makePlugin = (id, manifest, files = {}) => {
    const dir = path.join(root, id);
    fs.mkdirSync(dir, { recursive: true });
    if (manifest !== undefined) fs.writeFileSync(path.join(dir, 'plugin.json'), typeof manifest === 'string' ? manifest : JSON.stringify(manifest));
    for (const [name, text] of Object.entries(files)) {
      fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
      fs.writeFileSync(path.join(dir, name), text);
    }
    return dir;
  };
  const base = (extra = {}) => ({ id: 'ola', name: 'Olá', version: '1.0.0', apiVersion: 1, ...extra });

  beforeEach(() => { root = fs.mkdtempSync(path.join(os.tmpdir(), 'teamsty-manifest-')); });
  afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

  it('lê um plugin mínimo e aplica padrões', () => {
    const dir = makePlugin('ola', base({ page: 'page.js', styles: ['a.css'] }), { 'page.js': '', 'a.css': '' });
    const result = readManifest(dir);
    assert.equal(result.ok, true, result.error);
    const m = result.manifest;
    assert.equal(m.id, 'ola');
    assert.equal(m.frames, 'main');
    assert.deepEqual(m.assets, []);
    assert.deepEqual(m.settings, {});
    assert.equal(m.requiresReload, false);
    assert.equal(m.native, null);
    assert.equal(m.page, path.join(fs.realpathSync(dir), 'page.js'));
    assert.deepEqual(m.styles, [path.join(fs.realpathSync(dir), 'a.css')]);
    assert.equal(m.description, '');
    assert.deepEqual(m.authors, []);
  });

  it('recusa plugin.json ausente ou quebrado', () => {
    assert.deepEqual(readManifest(makePlugin('ola', undefined)), { ok: false, error: 'plugin.json ausente ou inválido' });
    assert.deepEqual(readManifest(makePlugin('xau', '{oops')), { ok: false, error: 'plugin.json ausente ou inválido' });
  });

  it('recusa apiVersion 2 com mensagem', () => {
    assert.deepEqual(readManifest(makePlugin('ola', base({ apiVersion: 2 }))), { ok: false, error: 'Requer uma versão mais nova do Teamsty' });
  });

  it('recusa id que não casa com a pasta', () => {
    assert.deepEqual(readManifest(makePlugin('outro', base())), { ok: false, error: 'id inválido' });
    assert.deepEqual(readManifest(makePlugin('Ruim', base({ id: 'Ruim' }))), { ok: false, error: 'id inválido' });
  });

  it('recusa page fora da pasta (../x.js e symlink para fora)', () => {
    fs.writeFileSync(path.join(root, 'fora.js'), '');
    assert.deepEqual(readManifest(makePlugin('ola', base({ page: '../fora.js' }))), { ok: false, error: 'arquivo fora do plugin: page' });
    const dir = makePlugin('link', base({ id: 'link', native: 'n.js' }));
    fs.symlinkSync(path.join(root, 'fora.js'), path.join(dir, 'n.js'));
    assert.deepEqual(readManifest(dir), { ok: false, error: 'arquivo fora do plugin: native' });
    assert.deepEqual(readManifest(makePlugin('falta', base({ id: 'falta', page: 'nao-existe.js' }))), { ok: false, error: 'arquivo fora do plugin: page' });
  });

  it('recusa select sem options e default de tipo errado', () => {
    const sel = makePlugin('ola', base({ settings: { cor: { type: 'select', label: 'Cor', default: 'a' } } }));
    assert.deepEqual(readManifest(sel), { ok: false, error: 'configuração inválida: cor' });
    const num = makePlugin('xau', base({ id: 'xau', settings: { n: { type: 'number', label: 'N', default: '3' } } }));
    assert.deepEqual(readManifest(num), { ok: false, error: 'configuração inválida: n' });
    const typ = makePlugin('tipo', base({ id: 'tipo', settings: { x: { type: 'color', label: 'X', default: '' } } }));
    assert.deepEqual(readManifest(typ), { ok: false, error: 'configuração inválida: x' });
  });

  it('isValidSetting checa tipo, tamanho e opções', () => {
    const schema = {
      on: { type: 'boolean', label: 'On', default: true },
      txt: { type: 'string', label: 'T', default: '' },
      n: { type: 'number', label: 'N', default: 1 },
      cor: { type: 'select', label: 'Cor', default: 'a', options: [{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }] },
    };
    assert.equal(isValidSetting(schema, 'on', false), true);
    assert.equal(isValidSetting(schema, 'on', 'false'), false);
    assert.equal(isValidSetting(schema, 'txt', 'x'.repeat(1000)), true);
    assert.equal(isValidSetting(schema, 'txt', 'x'.repeat(1001)), false);
    assert.equal(isValidSetting(schema, 'n', 2.5), true);
    assert.equal(isValidSetting(schema, 'n', Infinity), false);
    assert.equal(isValidSetting(schema, 'cor', 'b'), true);
    assert.equal(isValidSetting(schema, 'cor', 'c'), false);
    assert.equal(isValidSetting(schema, 'nada', 1), false);
    assert.deepEqual(settingsDefaults(schema), { on: true, txt: '', n: 1, cor: 'a' });
  });

  it('frames all é aceito', () => {
    const r = readManifest(makePlugin('ola', base({ frames: 'all', assets: ['img/'] }), { 'img/a.png': 'x' }));
    assert.equal(r.ok, true, r.error);
    assert.equal(r.manifest.frames, 'all');
    assert.equal(r.manifest.assets.length, 1);
    assert.deepEqual(readManifest(makePlugin('xau', base({ id: 'xau', frames: 'some' }))), { ok: false, error: 'plugin.json ausente ou inválido' });
  });

  it('panel dentro da pasta vira caminho real', () => {
    const r = readManifest(makePlugin('ola', base({ panel: 'tela.html' }), { 'tela.html': '<p>oi</p>' }));
    assert.equal(r.ok, true, r.error);
    assert.equal(r.manifest.panel, fs.realpathSync(path.join(root, 'ola', 'tela.html')));
    assert.equal(readManifest(makePlugin('sem', base({ id: 'sem' }))).manifest.panel, null);
  });

  it('panel fora da pasta ou não .html é recusado', () => {
    fs.writeFileSync(path.join(root, 'fora.html'), 'x');
    assert.deepEqual(readManifest(makePlugin('ola', base({ panel: '../fora.html' }))), { ok: false, error: 'arquivo fora do plugin: panel' });
    assert.deepEqual(readManifest(makePlugin('xau', base({ id: 'xau', panel: 'p.js' }), { 'p.js': 'x' })), { ok: false, error: 'plugin.json ausente ou inválido' });
  });
});
