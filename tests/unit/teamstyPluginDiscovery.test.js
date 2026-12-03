'use strict';

const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { discoverPlugins } = require('../../app/teamsty/main/plugins/discovery');

describe('teamsty plugin discovery', () => {
  let root;
  let officialDir;
  let externalDir;

  const plugin = (base, id, folder = id) => {
    const dir = path.join(base, folder);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'plugin.json'), JSON.stringify({ id, name: id, version: '1.0.0', apiVersion: 1 }));
  };
  const summary = (plugins) => [...plugins].map(([id, p]) => [id, p.source, p.result.ok]);

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'teamsty-disc-'));
    officialDir = path.join(root, 'official');
    externalDir = path.join(root, 'external');
    fs.mkdirSync(officialDir);
    fs.mkdirSync(externalDir);
    plugin(officialDir, 'decor');
  });
  afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

  it('sem externalDir lê só os oficiais', () => {
    plugin(externalDir, 'ext');
    const { plugins, ignored } = discoverPlugins({ officialDir });
    assert.deepEqual(summary(plugins), [['decor', 'official', true]]);
    assert.deepEqual(ignored, []);
  });

  it('lê os externos com source external', () => {
    plugin(externalDir, 'ext');
    const { plugins } = discoverPlugins({ officialDir, externalDir });
    assert.deepEqual(summary(plugins), [['decor', 'official', true], ['ext', 'external', true]]);
  });

  it('externalDir que não existe não lança', () => {
    const { plugins, ignored } = discoverPlugins({ officialDir, externalDir: path.join(root, 'nada') });
    assert.deepEqual(summary(plugins), [['decor', 'official', true]]);
    assert.deepEqual(ignored, []);
  });

  it('pasta externa com id de oficial vai para ignored', () => {
    plugin(externalDir, 'decor');
    const { plugins, ignored } = discoverPlugins({ officialDir, externalDir });
    assert.deepEqual(ignored, [{ folder: 'decor', reason: 'Já existe um plugin oficial com esse id' }]);
    assert.equal(plugins.get('decor').source, 'official');
    assert.equal(plugins.get('decor').result.manifest.dir, fs.realpathSync(path.join(officialDir, 'decor')));
  });

  it('arquivo solto é ignorado sem aviso', () => {
    fs.writeFileSync(path.join(externalDir, 'leia.txt'), 'x');
    const { plugins, ignored } = discoverPlugins({ officialDir, externalDir });
    assert.deepEqual(summary(plugins), [['decor', 'official', true]]);
    assert.deepEqual(ignored, []);
  });

  it('pasta externa sem plugin.json entra com result.ok false', () => {
    fs.mkdirSync(path.join(externalDir, 'vazio'));
    const { plugins } = discoverPlugins({ officialDir, externalDir });
    const entry = plugins.get('vazio');
    assert.equal(entry.source, 'external');
    assert.equal(entry.result.ok, false);
    assert.equal(entry.result.error, 'plugin.json ausente ou inválido');
  });

  it('pasta oculta é pulada', () => {
    fs.mkdirSync(path.join(externalDir, '.git'));
    fs.mkdirSync(path.join(externalDir, '.cache'));
    const { plugins, ignored } = discoverPlugins({ officialDir, externalDir });
    assert.deepEqual(summary(plugins), [['decor', 'official', true]]);
    assert.deepEqual(ignored, []);
  });
});
