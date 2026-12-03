'use strict';

const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { createPanelHost } = require('../../app/teamsty/settings-ui/panelHost');

describe('teamsty panel host', () => {
  let posted;
  let calls;
  let host;
  const frame = { name: 'iframe do painel' };
  const send = (data, source = frame) => host.onMessage({ source, data });
  const flush = () => new Promise((r) => setImmediate(r));

  beforeEach(() => {
    posted = [];
    calls = [];
    const api = {
      panelProfiles: async (...a) => { calls.push(['profiles', ...a]); return [{ key: 'default', name: 'Conta principal' }]; },
      panelCall: async (...a) => {
        calls.push(['call', ...a]);
        return a[2] === 'aviso' ? { ok: false, code: 'user', message: 'Senha incorreta.' } : { ok: true, value: 7 };
      },
      saveFile: async (...a) => { calls.push(['save', ...a]); return { ok: true, saved: true }; },
      copyText: async (...a) => { calls.push(['copy', ...a]); },
    };
    host = createPanelHost({ pluginId: 'decor', frameWindow: frame, api, post: (m) => posted.push(m) });
  });

  it('ignora mensagem de outra janela ou sem teamstyPanel', async () => {
    send({ teamstyPanel: 1, id: 1, op: 'profiles' }, { name: 'outra' });
    send({ id: 2, op: 'profiles' });
    send(null);
    await flush();
    assert.deepEqual(posted, []);
    assert.deepEqual(calls, []);
  });

  it('call usa o pluginId fixo e devolve o valor', async () => {
    send({ teamstyPanel: 1, id: 3, op: 'call', pluginId: 'outro', profile: 'p1', method: 'keyInfo', args: [{}] });
    await flush();
    assert.deepEqual(calls, [['call', 'decor', 'p1', 'keyInfo', [{}]]]);
    assert.deepEqual(posted, [{ teamstyPanel: 1, id: 3, ok: true, value: 7 }]);
  });

  it('erro com message chega ao iframe', async () => {
    send({ teamstyPanel: 1, id: 4, op: 'call', profile: 'p1', method: 'aviso', args: [] });
    await flush();
    assert.deepEqual(posted, [{ teamstyPanel: 1, id: 4, ok: false, code: 'user', message: 'Senha incorreta.' }]);
  });

  it('profiles, saveFile e copy respondem', async () => {
    send({ teamstyPanel: 1, id: 5, op: 'profiles' });
    send({ teamstyPanel: 1, id: 6, op: 'saveFile', name: 'chave.json', text: '{}' });
    send({ teamstyPanel: 1, id: 7, op: 'copy', text: 'abc' });
    await flush();
    assert.deepEqual(calls, [['profiles', 'decor'], ['save', 'chave.json', '{}'], ['copy', 'abc']]);
    assert.deepEqual(posted, [
      { teamstyPanel: 1, id: 5, ok: true, value: [{ key: 'default', name: 'Conta principal' }] },
      { teamstyPanel: 1, id: 6, ok: true, value: { saved: true } },
      { teamstyPanel: 1, id: 7, ok: true, value: null },
    ]);
  });

  it('op desconhecido ou argumentos errados respondem invalid', async () => {
    send({ teamstyPanel: 1, id: 8, op: 'apagarTudo' });
    send({ teamstyPanel: 1, id: 9, op: 'call', profile: 'p1', method: 3, args: [] });
    send({ teamstyPanel: 1, id: 10, op: 'copy', text: { x: 1 } });
    await flush();
    assert.deepEqual(posted.map((m) => [m.id, m.ok, m.code]), [[8, false, 'invalid'], [9, false, 'invalid'], [10, false, 'invalid']]);
    assert.deepEqual(calls, []);
  });

  it('falha da API vira erro genérico', async () => {
    host = createPanelHost({ pluginId: 'decor', frameWindow: frame, api: { copyText: async () => { throw new TypeError('x'); } }, post: (m) => posted.push(m) });
    send({ teamstyPanel: 1, id: 11, op: 'copy', text: 'abc' });
    await flush();
    assert.deepEqual(posted, [{ teamstyPanel: 1, id: 11, ok: false, code: 'io' }]);
  });
});
