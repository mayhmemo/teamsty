'use strict';

const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { readManifest } = require('../../app/teamsty/main/plugins/manifest');
const { createPluginManager } = require('../../app/teamsty/main/plugins/manager');
const { createDocument } = require('./teamstyFakeDom');
const { createSharedObserver } = require('../../app/teamsty/page/observer');
const { createLoader } = require('../../app/teamsty/page/loader');

const pluginsDir = path.join(__dirname, '..', '..', 'app', 'teamsty', 'plugins');

describe('teamsty example plugin', () => {
  let dataDir;
  beforeEach(() => { dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'teamsty-exemplo-')); });
  afterEach(() => fs.rmSync(dataDir, { recursive: true, force: true }));

  it('manifesto do exemplo é válido', () => {
    const result = readManifest(path.join(pluginsDir, 'exemplo'));
    assert.equal(result.ok, true, result.error);
    assert.deepEqual(Object.keys(result.manifest.settings), ['texto', 'cor', 'mostrar']);
  });

  it('click conta por perfil', async () => {
    const data = {};
    const store = { get: (k, d) => data[k] ?? d, set: (k, v) => { data[k] = v; } };
    const pages = { broadcast() {}, sendTo() {} };
    const mgr = createPluginManager({ store, pluginsDir, dataDir, fetch: async () => null, safeStorage: null, pages });
    await mgr.setEnabled('exemplo', true);
    assert.equal(await mgr.call('exemplo', 'click', [], { profileKey: 'default' }), 1);
    assert.equal(await mgr.call('exemplo', 'click', [], { profileKey: 'default' }), 2);
    assert.equal(await mgr.call('exemplo', 'click', [], { profileKey: 'trabalho' }), 1);
    assert.equal(await mgr.call('exemplo', 'count', [], { profileKey: 'default' }), 2);
    assert.equal(await mgr.call('exemplo', 'count', [], { profileKey: 'outro' }), 0);
    await mgr.setEnabled('exemplo', false);
  });

  it('a página põe o selo ao lado do avatar, segue as configurações e some ao desligar', async () => {
    const dom = createDocument();
    const calls = [];
    let stored = 2;
    const ipc = {
      invoke: async (...a) => { calls.push(a); if (a[2] === 'click') stored += 1; return { ok: true, value: stored }; },
      send: () => {},
    };
    const observer = createSharedObserver({ document: dom.document, MutationObserver: dom.MutationObserver });
    const loader = createLoader({ ipc, document: dom.document, observer });
    const trigger = dom.el('button', { 'data-tid': 'me-control-avatar-trigger' });
    dom.document.body.appendChild(dom.el('div', {}, [trigger]));
    const m = readManifest(path.join(pluginsDir, 'exemplo')).manifest;
    const plugin = (values) => ({ id: 'exemplo', dir: m.dir, page: m.page, styles: m.styles.map((f) => fs.readFileSync(f, 'utf8')), assetsDirs: [], frames: 'main', values });
    await loader.apply([plugin({ texto: 'Tasty', cor: 'rosa', mostrar: true })]);
    const badge = dom.document.querySelector('.teamsty-exemplo');
    assert.ok(badge);
    assert.equal(trigger.nextSibling, badge);
    await new Promise((r) => setTimeout(r, 0));
    assert.deepEqual(calls[0], ['teamsty:page:call', 'exemplo', 'count', []]);
    assert.equal(badge.textContent, 'Tasty 2');
    badge.click();
    await new Promise((r) => setTimeout(r, 0));
    assert.deepEqual(calls[1], ['teamsty:page:call', 'exemplo', 'click', []]);
    assert.equal(badge.textContent, 'Tasty 3');
    assert.equal(badge.title, 'Cliques neste perfil: 3');
    await loader.apply([plugin({ texto: 'Oi', cor: 'roxo', mostrar: false })]);
    assert.equal(badge.textContent, 'Oi 3');
    assert.equal(badge.getAttribute('data-cor'), 'roxo');
    assert.equal(badge.hasAttribute('hidden'), true);
    await loader.apply([]);
    assert.equal(dom.document.querySelector('.teamsty-exemplo'), null);
    assert.equal(dom.document.querySelector('[data-teamsty-plugin="exemplo"]'), null);
  });
});
