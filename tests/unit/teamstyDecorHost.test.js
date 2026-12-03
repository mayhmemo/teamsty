'use strict';

const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { createDocument } = require('./teamstyFakeDom');

const { createHost } = require(path.join(__dirname, '..', '..', 'app', 'teamsty', 'plugins', 'decor', 'host.js'));

describe('teamsty decor host', () => {
  let posted;
  let listeners;
  let parent;
  let location;
  let reply;
  let dom;

  const flush = () => new Promise((r) => setImmediate(r));
  const deliver = (data, source = parent) => { for (const fn of listeners) fn({ source, data }); };

  function make(search = '?profile=trabalho') {
    posted = [];
    listeners = new Set();
    location = { search, href: `file:///x/decor/popup.html${search}`, pathname: '/x/decor/popup.html' };
    parent = {
      postMessage: (msg, origin) => {
        assert.equal(origin, '*');
        posted.push(msg);
        const answer = reply(msg);
        if (answer) queueMicrotask(() => deliver({ teamstyPanel: 1, id: msg.id, ...answer }));
      },
    };
    dom = createDocument();
    const win = { addEventListener: (type, fn) => { assert.equal(type, 'message'); listeners.add(fn); } };
    return createHost({ win, parent, location, document: dom.document });
  }

  beforeEach(() => {
    reply = (msg) => {
      if (msg.op === 'profiles') return { ok: true, value: [{ key: 'default', name: 'Conta principal' }, { key: 'trabalho', name: 'Trabalho' }] };
      if (msg.op === 'call' && msg.method === 'whoami') return { ok: true, value: { guid: 'g' } };
      if (msg.op === 'call' && msg.method === 'setServer') return { ok: false, code: 'user', message: 'Endereço inválido.' };
      if (msg.op === 'call') return { ok: true, value: { feito: msg.args[0] } };
      return { ok: true, value: null };
    };
  });

  it('call manda o perfil da URL', async () => {
    const host = make();
    assert.deepEqual(await host.call('getServer', { a: 1 }), { feito: { a: 1 } });
    const sent = posted.find((m) => m.op === 'call');
    assert.deepEqual({ ...sent, id: 0 }, { teamstyPanel: 1, id: 0, op: 'call', profile: 'trabalho', method: 'getServer', args: [{ a: 1 }] });
    assert.equal(await host.findGuid(), 'g');
  });

  it('sem perfil na URL usa o primeiro aberto', async () => {
    const host = make('');
    await host.call('getServer');
    assert.equal(posted.find((m) => m.op === 'call').profile, 'default');
    assert.deepEqual(posted.find((m) => m.op === 'call').args, [{}]);
  });

  it('resposta de erro vira Error com message', async () => {
    const host = make();
    await assert.rejects(host.call('setServer', {}), { message: 'Endereço inválido.' });
    reply = () => ({ ok: false, code: 'invalid' });
    await assert.rejects(host.call('getServer'), (err) => err instanceof Error && typeof err.message === 'string' && err.message.length > 0);
  });

  it('mensagem sem teamstyPanel ou de outra janela é ignorada', async () => {
    const host = make();
    reply = () => null;
    let settled = false;
    const pending = host.copyText('abc').then(() => { settled = true; });
    await flush();
    const id = posted.at(-1).id;
    deliver({ id, ok: true, value: null });
    deliver({ teamstyPanel: 1, id, ok: true, value: null }, { outra: true });
    await flush();
    assert.equal(settled, false);
    deliver({ teamstyPanel: 1, id, ok: true, value: null });
    await pending;
    assert.equal(settled, true);
    assert.deepEqual({ ...posted.at(-1), id: 0 }, { teamstyPanel: 1, id: 0, op: 'copy', text: 'abc' });
  });

  it('texto de Teams não aberto fala de perfil, não de aba', () => {
    assert.match(make().texts.noTeams, /perfil/);
  });

  it('openOptions mantém o perfil', async () => {
    const host = make();
    await host.openOptions();
    assert.equal(location.href, 'options.html?profile=trabalho');
  });

  it('saveFile e builtinCatalog', async () => {
    const host = make();
    await host.saveFile('chave.json', '{}');
    assert.deepEqual({ ...posted.at(-1), id: 0 }, { teamstyPanel: 1, id: 0, op: 'saveFile', name: 'chave.json', text: '{}' });
    assert.deepEqual(await host.builtinCatalog(), { feito: {} });
    assert.equal(posted.at(-1).method, 'builtinCatalog');
  });

  it('barra com o perfil e os links das telas', async () => {
    const host = make();
    await host.mountBar();
    const bar = dom.document.querySelector('.teamsty-bar');
    assert.ok(bar);
    const select = bar.querySelector('select');
    assert.equal(select.value, 'trabalho');
    const links = bar.querySelectorAll('a').map((a) => [a.textContent, a.getAttribute('href')]);
    assert.deepEqual(links, [['Decoração', 'popup.html?profile=trabalho'], ['Chave e servidor', 'options.html?profile=trabalho']]);
    select.value = 'default';
    select.dispatch('change');
    assert.equal(location.href, 'popup.html?profile=default');
  });
});
