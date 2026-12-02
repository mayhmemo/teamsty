'use strict';

const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert/strict');

function fakeApp(defaults = {}) {
  const app = { calls: [], defaults: { ...defaults } };
  app.isDefaultProtocolClient = (scheme, exe) => app.defaults[scheme] === exe;
  app.setAsDefaultProtocolClient = (scheme, exe) => { app.calls.push(['set', scheme]); app.defaults[scheme] = exe; return true; };
  app.removeAsDefaultProtocolClient = (scheme, exe) => { app.calls.push(['remove', scheme]); if (app.defaults[scheme] === exe) delete app.defaults[scheme]; return true; };
  return app;
}

function memoryStore(initial = {}) {
  const data = structuredClone(initial);
  return { data, get: (k, d) => (k in data ? structuredClone(data[k]) : d), set: (k, v) => { data[k] = structuredClone(v); } };
}

describe('teamsty msteams option', () => {
  let protocols;
  const exe = '/opt/teamsty/teamsty';
  beforeEach(() => {
    const p = require.resolve('../../app/teamsty/main/protocols');
    delete require.cache[p];
    protocols = require(p);
  });

  it('padrão desligado não registra', () => {
    const app = fakeApp();
    protocols.registerDefaultProtocolClients(app, ['msteams'], exe, { enabled: protocols.readMsteamsSetting({ store: memoryStore() }) });
    assert.deepEqual(app.calls, []);
  });

  it('ligado registra cada esquema', () => {
    const app = fakeApp();
    const store = memoryStore({ general: { msteams: true } });
    protocols.registerDefaultProtocolClients(app, ['msteams', 'web+msteams'], exe, { enabled: protocols.readMsteamsSetting({ store }) });
    assert.deepEqual(app.calls, [['set', 'msteams'], ['set', 'web+msteams']]);
  });

  it('setMsteamsEnabled liga ao vivo e grava', () => {
    const app = fakeApp();
    const store = memoryStore();
    protocols.registerDefaultProtocolClients(app, ['msteams'], exe, { enabled: false });
    protocols.setMsteamsEnabled(true, { store });
    assert.deepEqual(store.data.general, { msteams: true });
    assert.deepEqual(app.calls, [['set', 'msteams']]);
  });

  it('desligar remove só onde o Teamsty é o padrão', () => {
    const app = fakeApp({ msteams: exe, 'web+msteams': '/usr/bin/teams-for-linux' });
    const store = memoryStore({ general: { msteams: true } });
    protocols.registerDefaultProtocolClients(app, ['msteams', 'web+msteams'], exe, { enabled: false });
    protocols.setMsteamsEnabled(false, { store });
    assert.deepEqual(app.calls, [['remove', 'msteams']]);
    assert.equal(app.defaults['web+msteams'], '/usr/bin/teams-for-linux');
    assert.deepEqual(store.data.general, { msteams: false });
  });

  it('erro ao ler o store vira false', () => {
    assert.equal(protocols.readMsteamsSetting({ store: { get() { throw new Error('x'); } } }), false);
    assert.equal(protocols.readMsteamsSetting({ store: memoryStore({ general: { msteams: 'sim' } }) }), false);
  });
});
