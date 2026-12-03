'use strict';

const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const EventEmitter = require('node:events');
const { createPageRegistry } = require('../../app/teamsty/main/pages');
const { registerPageIpc } = require('../../app/teamsty/main/pageIpc');

let nextId = 1;
function fakeWc() {
  const wc = new EventEmitter();
  wc.id = nextId++;
  wc.destroyed = false;
  wc.sent = [];
  wc.isDestroyed = () => wc.destroyed;
  wc.send = (...args) => wc.sent.push(args);
  wc.url = 'https://teams.microsoft.com/v2/';
  wc.getURL = () => wc.url;
  return wc;
}

describe('teamsty page registry', () => {
  it('registro lembra o perfil da view e usa default para a raiz', () => {
    const pages = createPageRegistry();
    const root = fakeWc();
    const work = fakeWc();
    pages.rememberProfile(work.id, 'work-1');
    pages.add(root);
    pages.add(work);
    pages.add(work);
    assert.equal(pages.size(), 2);
    assert.equal(pages.profileKeyOf(root), 'default');
    assert.equal(pages.profileKeyOf(work), 'work-1');
    assert.deepEqual(pages.all(), [root, work]);
  });

  it('broadcast pula webContents destruídos e esquece no destroyed', () => {
    const pages = createPageRegistry();
    const a = fakeWc();
    const b = fakeWc();
    pages.add(a);
    pages.add(b);
    b.destroyed = true;
    pages.broadcast('ch', 1);
    assert.deepEqual(a.sent, [['ch', 1]]);
    assert.deepEqual(b.sent, []);
    a.emit('destroyed');
    assert.equal(pages.size(), 1);
    assert.deepEqual(pages.all(), []);
  });

  it('sendTo só chega ao perfil pedido', () => {
    const pages = createPageRegistry();
    const root = fakeWc();
    const work = fakeWc();
    pages.rememberProfile(work.id, 'work-1');
    pages.add(root);
    pages.add(work);
    pages.sendTo('work-1', 'ch', 'x');
    pages.sendTo('default', 'ch', 'y');
    assert.deepEqual(work.sent, [['ch', 'x']]);
    assert.deepEqual(root.sent, [['ch', 'y']]);
  });
});

describe('teamsty page ipc', () => {
  let handlers;
  let listeners;
  let calls;
  let pages;
  let opened;
  let manager;
  const ipcMain = {
    handle: (ch, fn) => handlers.set(ch, fn),
    on: (ch, fn) => listeners.set(ch, fn),
  };

  beforeEach(() => {
    handlers = new Map();
    listeners = new Map();
    calls = [];
    opened = [];
    pages = createPageRegistry();
    manager = {
      pagePlugins: () => [{ id: 'alfa' }],
      call: async (...args) => {
        calls.push(['call', ...args]);
        if (args[1] === 'bad') throw Object.assign(new Error('x'), { code: 'not-available' });
        if (args[1] === 'aviso') throw Object.assign(new Error('Abra o Teams.'), { code: 'user' });
        return 42;
      },
      reportPageError: (id) => calls.push(['error', id]),
    };
    registerPageIpc({ ipcMain, manager, pages, openWindow: (w) => opened.push(w), safeMode: false, windowFor: (wc) => ({ win: wc.id }) });
  });

  it('hello registra o remetente e devolve plugins', async () => {
    const wc = fakeWc();
    assert.deepEqual(await handlers.get('teamsty:page:hello')({ sender: wc }), { safeMode: false, plugins: [{ id: 'alfa' }], splash: true });
    assert.equal(pages.size(), 1);
  });

  it('hello diz se o coelho da abertura está desligado', async () => {
    handlers.delete('teamsty:page:hello');
    registerPageIpc({ ipcMain, manager, pages, openWindow: () => {}, safeMode: false, splash: () => false });
    assert.equal((await handlers.get('teamsty:page:hello')({ sender: fakeWc() })).splash, false);
  });

  it('páginas fora dos hosts do Teams não recebem nem fazem nada', async () => {
    const wc = fakeWc();
    wc.url = 'https://login.empresa.example/';
    assert.deepEqual(await handlers.get('teamsty:page:hello')({ sender: wc }), { safeMode: false, plugins: [], splash: false });
    assert.equal(pages.size(), 0);
    assert.deepEqual(await handlers.get('teamsty:page:call')({ sender: wc }, 'alfa', 'm', []), { ok: false, code: 'not-available' });
    listeners.get('teamsty:page:error')({ sender: wc }, 'alfa');
    listeners.get('teamsty:page:open-window')({ sender: wc });
    assert.deepEqual(calls, []);
    assert.deepEqual(opened, []);
  });

  it('call com tipos errados lança TypeError', async () => {
    const event = { sender: fakeWc() };
    const call = handlers.get('teamsty:page:call');
    await assert.rejects(async () => call(event, 1, 'm', []), TypeError);
    await assert.rejects(async () => call(event, 'alfa', null, []), TypeError);
    await assert.rejects(async () => call(event, 'alfa', 'm', 'x'), TypeError);
    assert.deepEqual(calls, []);
  });

  it('call usa o perfil do remetente', async () => {
    const wc = fakeWc();
    pages.rememberProfile(wc.id, 'work-1');
    assert.deepEqual(await handlers.get('teamsty:page:call')({ sender: wc }, 'alfa', 'm', [1, 2]), { ok: true, value: 42 });
    assert.deepEqual(calls, [['call', 'alfa', 'm', [1, 2], { profileKey: 'work-1' }]]);
  });

  it('code user chega à página com a mensagem', async () => {
    assert.deepEqual(await handlers.get('teamsty:page:call')({ sender: fakeWc() }, 'alfa', 'aviso', []), { ok: false, code: 'user', message: 'Abra o Teams.' });
  });

  it('call com erro de código vira { ok:false, code }', async () => {
    assert.deepEqual(await handlers.get('teamsty:page:call')({ sender: fakeWc() }, 'alfa', 'bad', []), { ok: false, code: 'not-available' });
  });

  it('error marca o plugin e open-window abre pela janela do remetente', () => {
    listeners.get('teamsty:page:error')({ sender: fakeWc() }, 'alfa');
    listeners.get('teamsty:page:error')({ sender: fakeWc() }, 42);
    assert.deepEqual(calls, [['error', 'alfa']]);
    const wc = fakeWc();
    listeners.get('teamsty:page:open-window')({ sender: wc });
    assert.deepEqual(opened, [{ win: wc.id }]);
  });
});

describe('teamsty profile hook', () => {
  it('teamstyProfileView lembra o perfil no registro global', () => {
    const hooks = require('../../app/teamsty/main/hooks');
    const { getPageRegistry } = require('../../app/teamsty/main/pages');
    hooks.teamstyProfileView(9001, 'perfil-x');
    const wc = fakeWc();
    wc.id = 9001;
    assert.equal(getPageRegistry().profileKeyOf(wc), 'perfil-x');
  });

  it('janela aberta por um perfil (pop-out) usa o perfil dele e é esquecida ao fechar', () => {
    const hooks = require('../../app/teamsty/main/hooks');
    const { getPageRegistry } = require('../../app/teamsty/main/pages');
    const child = fakeWc();
    hooks.teamstyProfileDescendant(child, 'perfil-y');
    assert.equal(getPageRegistry().profileKeyOf(child), 'perfil-y');
    child.emit('destroyed');
    assert.equal(getPageRegistry().profileKeyOf(child), 'default');
  });

  it('o gancho de pop-outs está no rastreio de descendentes do upstream', () => {
    const source = require('node:fs').readFileSync(require.resolve('../../app/mainAppWindow/profileViewManager.js'), 'utf8');
    const body = source.slice(source.indexOf('#trackDescendant(webContents, owner, details) {'));
    assert.match(body.slice(0, 1200), /teamstyProfileDescendant\(webContents, owner\.profileId\)/);
  });

  it('liveProfiles lista uma vez por perfil e esquece páginas destruídas', () => {
    const { createPageRegistry } = require('../../app/teamsty/main/pages');
    const reg = createPageRegistry();
    const [raiz, a1, a2, b] = [fakeWc(), fakeWc(), fakeWc(), fakeWc()];
    reg.rememberProfile(a1.id, 'perfil-a');
    reg.rememberProfile(a2.id, 'perfil-a');
    reg.rememberProfile(b.id, 'perfil-b');
    for (const wc of [raiz, a1, a2, b]) reg.add(wc);
    assert.deepEqual(reg.liveProfiles(), [
      { key: 'default', profileId: null },
      { key: 'perfil-a', profileId: 'perfil-a' },
      { key: 'perfil-b', profileId: 'perfil-b' },
    ]);
    b.destroyed = true;
    b.emit('destroyed');
    assert.deepEqual(reg.liveProfiles().map((p) => p.key), ['default', 'perfil-a']);
  });
});
