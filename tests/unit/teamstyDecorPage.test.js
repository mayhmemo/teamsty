'use strict';

const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const DECOR = path.join(__dirname, '..', '..', 'app', 'teamsty', 'plugins', 'decor');
const { createAdapter } = require(path.join(DECOR, 'page.js'));
const catalog = require(path.join(DECOR, 'decorations', 'catalog.json'));

const GUID = '0f8fad5b-d9cb-469f-a165-70867728950e';

describe('teamsty decor page', () => {
  let calls;
  let observed;
  let changed;
  let core;
  let deps;
  let timers;
  let adapter;

  beforeEach(() => {
    calls = [];
    observed = new Map();
    changed = new Set();
    timers = [];
    core = { guid: null, started: 0, stopped: 0, start() { this.started += 1; }, stop() { this.stopped += 1; }, findOwnGuid() { return this.guid; } };
    const ctx = {
      native: {
        call: async (...a) => { calls.push(a); return { decorations: {} }; },
        on: (event, fn) => { assert.equal(event, 'changed'); changed.add(fn); return () => changed.delete(fn); },
      },
      assetUrl: (rel) => `data:teste,${rel}`,
      observe: (selector, fn) => { observed.set(selector, fn); return () => observed.delete(selector); },
      log: { warn() {}, info() {}, error() {} },
    };
    const env = {
      document: { nome: 'documento' },
      MutationObserver: class {},
      setInterval: (fn, ms) => { timers.push({ fn, ms }); return timers.length; },
      clearInterval: (id) => { timers[id - 1].cleared = true; },
      createDecorPage: (d) => { deps = d; return core; },
    };
    adapter = createAdapter(ctx, env);
  });
  afterEach(() => adapter.stop());

  it('decoração embutida aparece com data: URL', () => {
    assert.equal(core.started, 1);
    assert.equal(deps.document.nome, 'documento');
    assert.deepEqual([...deps.builtin.keys()], catalog.map((d) => d.id));
    assert.equal(deps.builtin.get('aro-roxo'), 'data:teste,decorations/aro-roxo.svg');
  });

  it('call e changed vão para a parte nativa', async () => {
    await deps.call('lookup', { prefixes: ['abcd'] });
    assert.deepEqual(calls, [['lookup', { prefixes: ['abcd'] }]]);
    let refreshed = 0;
    const off = deps.onChanged(() => { refreshed += 1; });
    for (const fn of changed) fn();
    assert.equal(refreshed, 1);
    off();
    assert.equal(changed.size, 0);
  });

  it('me-control manda o GUID uma vez', async () => {
    const onMe = observed.get('[data-tid="me-control-avatar"]');
    assert.ok(onMe);
    onMe({});
    assert.deepEqual(calls, []);
    core.guid = GUID;
    onMe({});
    onMe({});
    await new Promise((r) => setImmediate(r));
    assert.deepEqual(calls, [['me', GUID]]);
    const check = timers.find((t) => t.ms <= 60_000);
    check.fn();
    await new Promise((r) => setImmediate(r));
    assert.deepEqual(calls, [['me', GUID]], 'só repete no reenvio periódico');
  });

  it('reenvia o GUID de tempos em tempos (a parte nativa pode ter reiniciado)', async () => {
    core.guid = GUID;
    observed.get('[data-tid="me-control-avatar"]')({});
    const resend = timers.find((t) => t.ms > 60_000);
    resend.fn();
    await new Promise((r) => setImmediate(r));
    assert.deepEqual(calls, [['me', GUID], ['me', GUID]]);
  });

  it('desligar remove os overlays', () => {
    adapter.stop();
    assert.equal(core.stopped, 1);
    assert.ok(timers.every((t) => t.cleared));
    adapter.stop();
    assert.equal(core.stopped, 1);
  });
});

describe('teamsty decor manifest', () => {
  it('manifesto do Decor é válido e tem painel', () => {
    const { readManifest } = require('../../app/teamsty/main/plugins/manifest');
    const result = readManifest(DECOR);
    assert.equal(result.error, undefined);
    assert.equal(result.manifest.id, 'decor');
    assert.equal(result.manifest.panel, path.join(DECOR, 'popup.html'));
    assert.deepEqual(result.manifest.assets, [path.join(DECOR, 'decorations')]);
  });
});
