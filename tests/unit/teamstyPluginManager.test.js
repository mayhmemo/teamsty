'use strict';

const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createPluginManager } = require('../../app/teamsty/main/plugins/manager');

function memoryStore(initial = {}) {
  const data = structuredClone(initial);
  return { data, get: (k, d) => (k in data ? structuredClone(data[k]) : d), set: (k, v) => { data[k] = structuredClone(v); } };
}

const fakeSafeStorage = {
  isEncryptionAvailable: () => true,
  encryptString: (t) => Buffer.from(t, 'utf8'),
  decryptString: (b) => b.toString('utf8'),
};

describe('teamsty plugin manager', () => {
  let root;
  let pluginsDir;
  let dataDir;
  let store;
  let sent;
  let log;
  let pages;
  let externalDir;

  const plugin = (id, manifest = {}, files = {}, base = pluginsDir) => {
    const dir = path.join(base, id);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'plugin.json'), JSON.stringify({ id, name: id.toUpperCase(), version: '1.0.0', apiVersion: 1, ...manifest }));
    for (const [name, text] of Object.entries(files)) fs.writeFileSync(path.join(dir, name), text);
  };
  // native.js that records lifecycle calls in a global log shared with the test
  const nativeSource = (body) => `module.exports = ${body};`;

  const make = (opts = {}) => createPluginManager({ store, pluginsDir, dataDir, fetch: async () => null, safeStorage: fakeSafeStorage, pages, ...opts });

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'teamsty-mgr-'));
    pluginsDir = path.join(root, 'plugins');
    externalDir = path.join(root, 'external');
    dataDir = path.join(root, 'data');
    fs.mkdirSync(pluginsDir);
    store = memoryStore();
    sent = [];
    log = [];
    globalThis.__teamstyTestLog = log;
    pages = {
      broadcast: (channel, payload) => sent.push(['all', channel, payload]),
      sendTo: (key, channel, payload) => sent.push([key, channel, payload]),
    };
  });

  afterEach(() => {
    delete globalThis.__teamstyTestLog;
    fs.rmSync(root, { recursive: true, force: true });
  });

  it('plugins vêm desligados e aparecem na lista', () => {
    plugin('bravo', { description: 'B' });
    plugin('alfa', { settings: { on: { type: 'boolean', label: 'On', default: true } } });
    const list = make().list();
    assert.deepEqual(list.map((p) => [p.id, p.enabled, p.official, p.error]), [['alfa', false, true, null], ['bravo', false, true, null]]);
    assert.deepEqual(list[0].values, { on: true });
    assert.equal(list[1].description, 'B');
  });

  it('ligar dá start na parte nativa e avisa as páginas', async () => {
    plugin('alfa', { native: 'native.js', page: 'page.js' }, {
      'native.js': nativeSource(`{ start(ctx) { globalThis.__teamstyTestLog.push('start'); ctx.expose({ hi: () => 'oi' }); }, stop() { globalThis.__teamstyTestLog.push('stop'); } }`),
      'page.js': '',
    });
    const mgr = make();
    let changed = 0;
    mgr.on('changed', () => changed++);
    await mgr.setEnabled('alfa', true);
    assert.deepEqual(log, ['start']);
    assert.deepEqual(store.data.plugins.enabled, ['alfa']);
    assert.equal(mgr.list()[0].enabled, true);
    assert.equal(changed, 1);
    const [, channel, payload] = sent.at(-1);
    assert.equal(channel, 'teamsty:page:plugins');
    assert.deepEqual(payload.map((p) => p.id), ['alfa']);
    assert.equal(await mgr.call('alfa', 'hi', [], { profileKey: 'default' }), 'oi');
  });

  it('desligar dá stop e remove métodos expostos', async () => {
    plugin('alfa', { native: 'native.js' }, {
      'native.js': nativeSource(`{ start(ctx) { ctx.expose({ hi: () => 1 }); }, stop() { globalThis.__teamstyTestLog.push('stop'); } }`),
    });
    const mgr = make();
    await mgr.setEnabled('alfa', true);
    await mgr.setEnabled('alfa', false);
    assert.deepEqual(log, ['stop']);
    assert.deepEqual(store.data.plugins.enabled, []);
    await assert.rejects(mgr.call('alfa', 'hi', [], { profileKey: 'default' }), { code: 'not-available' });
  });

  it('start que lança marca erro e não derruba os outros', async (t) => {
    t.mock.method(console, 'error', () => {});
    plugin('alfa', { native: 'native.js' }, { 'native.js': nativeSource(`{ start() { throw new Error('boom /home/fulano'); } }`) });
    plugin('bravo', { native: 'native.js' }, { 'native.js': nativeSource(`{ start(ctx) { ctx.expose({ ok: () => true }); } }`) });
    plugin('carlos', { native: 'native.js' }, { 'native.js': 'throw new Error("require falhou")' });
    store = memoryStore({ plugins: { enabled: ['alfa', 'bravo', 'carlos'], settings: {} } });
    const mgr = make();
    await mgr.startAll();
    const byId = Object.fromEntries(mgr.list().map((p) => [p.id, p]));
    assert.equal(byId.alfa.error, 'Falhou ao iniciar');
    assert.equal(byId.carlos.error, 'Falhou ao iniciar');
    assert.equal(byId.alfa.enabled, true);
    assert.equal(byId.bravo.error, null);
    assert.equal(await mgr.call('bravo', 'ok', [], { profileKey: 'default' }), true);
    await assert.rejects(mgr.call('alfa', 'x', [], { profileKey: 'default' }), { code: 'not-available' });
    const logged = console.error.mock.calls.map((c) => c.arguments.join(' ')).join('\n');
    assert.ok(!logged.includes('fulano'));
  });

  it('start que nunca resolve vira erro em 5 s', async (t) => {
    t.mock.method(console, 'error', () => {});
    plugin('alfa', { native: 'native.js' }, { 'native.js': nativeSource(`{ start() { return new Promise(() => {}); } }`) });
    const mgr = make({ startTimeoutMs: 30 });
    await mgr.setEnabled('alfa', true);
    assert.equal(mgr.list()[0].error, 'Falhou ao iniciar');
  });

  it('call de método não exposto, de plugin desligado ou de outro plugin dá not-available', async () => {
    plugin('alfa', { native: 'native.js' }, { 'native.js': nativeSource(`{ start(ctx) { ctx.expose({ a: () => 'a' }); } }`) });
    plugin('bravo', { native: 'native.js' }, { 'native.js': nativeSource(`{ start(ctx) { ctx.expose({ b: () => 'b' }); } }`) });
    const mgr = make();
    await mgr.setEnabled('alfa', true);
    const caller = { profileKey: 'default' };
    await assert.rejects(mgr.call('alfa', 'nada', [], caller), { code: 'not-available' });
    await assert.rejects(mgr.call('alfa', 'b', [], caller), { code: 'not-available' });
    await assert.rejects(mgr.call('bravo', 'b', [], caller), { code: 'not-available' });
    await assert.rejects(mgr.call('alfa', 'toString', [], caller), { code: 'not-available' });
    await assert.rejects(mgr.call('zulu', 'a', [], caller), { code: 'not-available' });
  });

  it('erro num método exposto vira plugin-error', async (t) => {
    t.mock.method(console, 'error', () => {});
    plugin('alfa', { native: 'native.js' }, { 'native.js': nativeSource(`{ start(ctx) { ctx.expose({ bad: () => { throw new Error('x'); } }); } }`) });
    const mgr = make();
    await mgr.setEnabled('alfa', true);
    await assert.rejects(mgr.call('alfa', 'bad', [], { profileKey: 'default' }), { code: 'plugin-error' });
  });

  it('call passa caller e profileStorage do perfil certo', async () => {
    plugin('alfa', { native: 'native.js' }, {
      'native.js': nativeSource(`{ start(ctx) { ctx.expose({ count(call, by) { const n = call.profileStorage.get('n', 0) + by; call.profileStorage.set('n', n); return { n, who: call.caller.profileId }; } }); } }`),
    });
    const mgr = make();
    await mgr.setEnabled('alfa', true);
    assert.deepEqual(await mgr.call('alfa', 'count', [1], { profileKey: 'default' }), { n: 1, who: 'default' });
    assert.deepEqual(await mgr.call('alfa', 'count', [1], { profileKey: 'default' }), { n: 2, who: 'default' });
    assert.deepEqual(await mgr.call('alfa', 'count', [5], { profileKey: 'work' }), { n: 5, who: 'work' });
  });

  it('setSetting inválido lança e não grava, válido avisa onChange', async () => {
    plugin('alfa', { native: 'native.js', page: 'page.js', settings: { txt: { type: 'string', label: 'T', default: 'a' } } }, {
      'native.js': nativeSource(`{ start(ctx) { globalThis.__teamstyTestLog.push(ctx.settings.get().txt); ctx.settings.onChange((v) => globalThis.__teamstyTestLog.push(v.txt)); } }`),
      'page.js': '',
    });
    const mgr = make();
    await mgr.setEnabled('alfa', true);
    assert.throws(() => mgr.setSetting('alfa', 'txt', 3), { code: 'invalid' });
    assert.throws(() => mgr.setSetting('alfa', 'outra', 'x'), { code: 'invalid' });
    assert.equal(store.data.plugins.settings.alfa, undefined);
    mgr.setSetting('alfa', 'txt', 'b');
    assert.deepEqual(log, ['a', 'b']);
    assert.deepEqual(store.data.plugins.settings.alfa, { txt: 'b' });
    assert.deepEqual(sent.at(-1)[2][0].values, { txt: 'b' });
  });

  it('emitTo manda só para o perfil pedido', async () => {
    plugin('alfa', { native: 'native.js' }, {
      'native.js': nativeSource(`{ start(ctx) { ctx.emit('todos', 1); ctx.emitTo('work', 'so-work', 2); } }`),
    });
    await make().setEnabled('alfa', true);
    const events = sent.filter(([, ch]) => ch === 'teamsty:page:event');
    assert.deepEqual(events, [
      ['all', 'teamsty:page:event', { pluginId: 'alfa', event: 'todos', data: 1 }],
      ['work', 'teamsty:page:event', { pluginId: 'alfa', event: 'so-work', data: 2 }],
    ]);
  });

  it('modo seguro: nada inicia e pagePlugins vem vazio', async () => {
    plugin('alfa', { native: 'native.js', page: 'page.js' }, {
      'native.js': nativeSource(`{ start() { globalThis.__teamstyTestLog.push('start'); } }`),
      'page.js': '',
    });
    store = memoryStore({ plugins: { enabled: ['alfa'], settings: {} } });
    const mgr = make({ safeMode: true });
    await mgr.startAll();
    await mgr.setEnabled('alfa', true);
    assert.deepEqual(log, []);
    assert.deepEqual(mgr.pagePlugins(), []);
    assert.equal(mgr.list()[0].enabled, true);
  });

  it('manifesto inválido aparece com erro e não liga', async () => {
    plugin('alfa', { apiVersion: 9 });
    const mgr = make();
    assert.equal(mgr.list()[0].error, 'Requer uma versão mais nova do Teamsty');
    assert.equal(mgr.list()[0].valid, false);
    await assert.rejects(mgr.setEnabled('alfa', true), { code: 'invalid' });
    assert.equal(store.data.plugins, undefined);
  });

  it('pagePlugins traz CSS lido e valores; erro de página marca e desligar limpa', async () => {
    plugin('alfa', { page: 'page.js', styles: ['a.css'], assets: ['img'], settings: { n: { type: 'number', label: 'N', default: 1 } } }, { 'page.js': '', 'a.css': '.a{}' });
    fs.mkdirSync(path.join(pluginsDir, 'alfa', 'img'));
    const mgr = make();
    await mgr.setEnabled('alfa', true);
    const [p] = mgr.pagePlugins();
    assert.deepEqual([p.id, p.styles, p.values, p.frames], ['alfa', ['.a{}'], { n: 1 }, 'main']);
    assert.equal(p.page, fs.realpathSync(path.join(pluginsDir, 'alfa', 'page.js')));
    assert.equal(p.dir, fs.realpathSync(path.join(pluginsDir, 'alfa')));
    assert.deepEqual(p.assetsDirs, [fs.realpathSync(path.join(pluginsDir, 'alfa', 'img'))]);
    mgr.reportPageError('alfa');
    assert.equal(mgr.list()[0].error, 'Falhou na página');
    mgr.reportPageError('zulu');
    await mgr.setEnabled('alfa', false);
    assert.equal(mgr.list()[0].error, null);
  });

  it('ligar e desligar ao mesmo tempo termina desligado, sem parte nativa rodando', async () => {
    plugin('alfa', { native: 'native.js' }, { 'native.js': 'module.exports = {};' });
    let starts = 0;
    let stops = 0;
    const mod = {
      start: () => { starts++; return new Promise((r) => setTimeout(r, 20)); },
      stop: () => { stops++; },
    };
    const mgr = make({ requireFn: () => mod });
    await Promise.all([mgr.setEnabled('alfa', true), mgr.setEnabled('alfa', false)]);
    assert.equal(mgr.list()[0].enabled, false);
    assert.equal(starts, stops);
    await assert.rejects(mgr.call('alfa', 'x', [], { profileKey: 'default' }), { code: 'not-available' });
  });

  it('ligar duas vezes ao mesmo tempo inicia uma vez só', async () => {
    plugin('alfa', { native: 'native.js' }, { 'native.js': 'module.exports = {};' });
    let starts = 0;
    const mod = { start: () => { starts++; return new Promise((r) => setTimeout(r, 20)); } };
    const mgr = make({ requireFn: () => mod });
    await Promise.all([mgr.setEnabled('alfa', true), mgr.setEnabled('alfa', true), mgr.startAll()]);
    assert.equal(starts, 1);
  });

  it('erro com code user passa a mensagem; erro comum continua plugin-error', async () => {
    plugin('alfa', { native: 'native.js' }, {
      'native.js': nativeSource(`{ start(ctx) { ctx.expose({
        avisa() { throw Object.assign(new Error('Senha incorreta.'), { code: 'user' }); },
        quebra() { throw new Error('/home/x/segredo'); },
      }); } }`),
    });
    const mgr = make();
    await mgr.setEnabled('alfa', true);
    await assert.rejects(mgr.call('alfa', 'avisa', [], { profileKey: 'default' }), (err) => err.code === 'user' && err.message === 'Senha incorreta.');
    await assert.rejects(mgr.call('alfa', 'quebra', [], { profileKey: 'default' }), (err) => err.code === 'plugin-error' && !err.message.includes('segredo'));
  });

  it('caller.source chega ao método', async () => {
    plugin('alfa', { native: 'native.js' }, {
      'native.js': nativeSource(`{ start(ctx) { ctx.expose({ quem(call) { return call.caller; } }); } }`),
    });
    const mgr = make();
    await mgr.setEnabled('alfa', true);
    assert.deepEqual(await mgr.call('alfa', 'quem', [], { profileKey: 'default' }), { profileId: 'default', source: 'page' });
    assert.deepEqual(await mgr.call('alfa', 'quem', [], { profileKey: 'p1', source: 'panel' }), { profileId: 'p1', source: 'panel' });
  });

  it('list traz hasPanel e panelUrl', () => {
    plugin('alfa', { panel: 'p.html' }, { 'p.html': '<p></p>' });
    plugin('bravo');
    const [alfa, bravo] = make().list();
    assert.equal(alfa.hasPanel, true);
    assert.equal(alfa.panelUrl, 'teamsty-plugin://alfa/p.html');
    assert.equal(bravo.hasPanel, false);
    assert.equal(bravo.panelUrl, null);
  });

  it('panelDir só para plugin ligado com painel', async () => {
    plugin('alfa', { panel: 'p.html' }, { 'p.html': '<p></p>' });
    plugin('bravo');
    const mgr = make();
    assert.equal(mgr.panelDir('alfa'), null);
    await mgr.setEnabled('alfa', true);
    await mgr.setEnabled('bravo', true);
    assert.equal(mgr.panelDir('alfa'), fs.realpathSync(path.join(pluginsDir, 'alfa')));
    assert.equal(mgr.panelDir('bravo'), null);
    assert.equal(mgr.panelDir('nada'), null);
  });

  it('panelDir fica vazio no modo seguro', async () => {
    plugin('alfa', { panel: 'p.html' }, { 'p.html': '<p></p>' });
    await make().setEnabled('alfa', true);
    assert.equal(make({ safeMode: true }).panelDir('alfa'), null);
  });
  it('ctx.log do nativo chega ao buffer', async () => {
    const { createLogBuffer } = require('../../app/teamsty/main/logBuffer');
    const logs = createLogBuffer();
    plugin('alfa', { native: 'native.js' }, { 'native.js': nativeSource(`{ start(ctx) { ctx.log.warn('oi'); } }`) });
    const mgr = make({ logs });
    await mgr.setEnabled('alfa', true);
    assert.deepEqual(logs.list().map(({ level, source, text }) => ({ level, source, text })), [{ level: 'warn', source: 'alfa', text: 'oi' }]);
  });
  describe('plugins externos', () => {
    const { createLogBuffer } = require('../../app/teamsty/main/logBuffer');
    const external = (id, manifest = {}, files = {}) => plugin(id, manifest, files, externalDir);
    const tracked = (tag) => nativeSource(`{ start() { globalThis.__teamstyTestLog.push('${tag}'); }, stop() { globalThis.__teamstyTestLog.push('stop'); } }`);
    const makeExt = (opts = {}) => make({ externalDir, ...opts });

    beforeEach(() => fs.mkdirSync(externalDir));

    it('externo não aparece com modo desligado', async () => {
      external('ext', { native: 'native.js' }, { 'native.js': tracked('start') });
      const mgr = makeExt();
      assert.equal(mgr.isDeveloperMode(), false);
      assert.equal(mgr.list().some((p) => p.id === 'ext'), false);
      await assert.rejects(mgr.setEnabled('ext', true), { code: 'invalid' });
      assert.deepEqual(log, []);
    });

    it('ligar o modo lista o externo desligado e com selo', async () => {
      external('ext');
      plugin('alfa');
      const mgr = makeExt();
      await mgr.setDeveloperMode(true);
      assert.equal(mgr.isDeveloperMode(), true);
      assert.deepEqual(store.data.developer, { enabled: true });
      const ext = mgr.list().find((p) => p.id === 'ext');
      assert.deepEqual([ext.source, ext.official, ext.enabled], ['external', false, false]);
      const alfa = mgr.list().find((p) => p.id === 'alfa');
      assert.deepEqual([alfa.source, alfa.official], ['official', true]);
    });

    it('externo só inicia depois de ligado', async () => {
      external('ext', { native: 'native.js' }, { 'native.js': tracked('start') });
      const mgr = makeExt();
      await mgr.startAll();
      await mgr.setDeveloperMode(true);
      assert.deepEqual(log, []);
      await mgr.setEnabled('ext', true);
      assert.deepEqual(log, ['start']);
      assert.equal(mgr.isExternal('ext'), true);
      assert.equal(mgr.hasNative('ext'), true);
    });

    it('desligar o modo para e tira da lista de ligados', async () => {
      external('ext', { native: 'native.js', page: 'page.js' }, { 'native.js': tracked('start'), 'page.js': '' });
      const mgr = makeExt();
      await mgr.setDeveloperMode(true);
      await mgr.setEnabled('ext', true);
      await mgr.setDeveloperMode(false);
      assert.deepEqual(log, ['start', 'stop']);
      assert.deepEqual(store.data.plugins.enabled, []);
      assert.deepEqual(mgr.pagePlugins(), []);
      assert.deepEqual(sent.at(-1)[2], []);
      assert.equal(mgr.list().some((p) => p.id === 'ext'), false);
    });

    it('religar o modo não religa o externo', async () => {
      external('ext', { native: 'native.js' }, { 'native.js': tracked('start') });
      const mgr = makeExt();
      await mgr.setDeveloperMode(true);
      await mgr.setEnabled('ext', true);
      await mgr.setDeveloperMode(false);
      await mgr.setDeveloperMode(true);
      assert.equal(mgr.list().find((p) => p.id === 'ext').enabled, false);
      assert.deepEqual(log, ['start', 'stop']);
    });

    it('oficial continua ligado ao desligar o modo', async () => {
      plugin('alfa', { native: 'native.js' }, { 'native.js': tracked('alfa') });
      const mgr = makeExt();
      await mgr.setDeveloperMode(true);
      await mgr.setEnabled('alfa', true);
      await mgr.setDeveloperMode(false);
      assert.deepEqual(log, ['alfa']);
      assert.deepEqual(store.data.plugins.enabled, ['alfa']);
    });

    it('reload pega código novo do nativo', async () => {
      external('ext', { native: 'native.js' }, { 'native.js': tracked('start') });
      const mgr = makeExt();
      await mgr.setDeveloperMode(true);
      await mgr.setEnabled('ext', true);
      fs.writeFileSync(path.join(externalDir, 'ext', 'native.js'), tracked('start2'));
      await mgr.reload();
      assert.deepEqual(log, ['start', 'stop', 'start2']);
    });

    it('reload chama clearRequire com a pasta de cada plugin', async () => {
      external('ext');
      const cleared = [];
      const mgr = makeExt({ clearRequire: (dir) => cleared.push(dir) });
      await mgr.setDeveloperMode(true);
      await mgr.reload();
      assert.ok(cleared.includes(fs.realpathSync(path.join(externalDir, 'ext'))));
    });

    it('reload sobe a revision e acha plugin novo', async () => {
      external('ext', { page: 'page.js' }, { 'page.js': '' });
      const mgr = makeExt();
      await mgr.setDeveloperMode(true);
      await mgr.setEnabled('ext', true);
      assert.equal(mgr.pagePlugins()[0].revision, 0);
      external('novo');
      await mgr.reload();
      assert.equal(mgr.pagePlugins()[0].revision, 1);
      assert.equal(mgr.list().some((p) => p.id === 'novo'), true);
      assert.equal(sent.at(-1)[1], 'teamsty:page:plugins');
    });

    it('reload limpa o erro de página', async () => {
      external('ext', { page: 'page.js' }, { 'page.js': '' });
      const mgr = makeExt();
      await mgr.setDeveloperMode(true);
      await mgr.setEnabled('ext', true);
      mgr.reportPageError('ext');
      assert.equal(mgr.list().find((p) => p.id === 'ext').error, 'Falhou na página');
      await mgr.reload();
      assert.equal(mgr.list().find((p) => p.id === 'ext').error, null);
    });

    it('externo que lança no start é marcado e vai para os logs', async (t) => {
      t.mock.method(console, 'error', () => {});
      const logs = createLogBuffer();
      external('ext', { native: 'native.js' }, { 'native.js': nativeSource(`{ start() { throw new TypeError('x'); } }`) });
      const mgr = makeExt({ logs });
      await mgr.setDeveloperMode(true);
      await mgr.setEnabled('ext', true);
      assert.equal(mgr.list().find((p) => p.id === 'ext').error, 'Falhou ao iniciar');
      assert.deepEqual(logs.list().map(({ level, source, text }) => ({ level, source, text })),
        [{ level: 'error', source: 'ext', text: 'Falhou ao iniciar (TypeError)' }]);
    });

    it('erro de página vai para os logs', async () => {
      const logs = createLogBuffer();
      plugin('alfa', { page: 'page.js' }, { 'page.js': '' });
      const mgr = makeExt({ logs });
      await mgr.setEnabled('alfa', true);
      mgr.reportPageError('alfa');
      assert.equal(logs.list()[0].text, 'Falhou na página');
    });

    it('ignored vem da descoberta só com modo ligado', async () => {
      plugin('alfa');
      external('alfa');
      const mgr = makeExt();
      assert.deepEqual(mgr.ignored(), []);
      await mgr.setDeveloperMode(true);
      assert.deepEqual(mgr.ignored(), [{ folder: 'alfa', reason: 'Já existe um plugin oficial com esse id' }]);
    });

    it('modo ligado no store descobre externos já no início', async () => {
      external('ext', { native: 'native.js' }, { 'native.js': tracked('start') });
      store.set('developer', { enabled: true });
      store.set('plugins', { enabled: ['ext'], settings: {} });
      const mgr = makeExt();
      await mgr.startAll();
      assert.deepEqual(log, ['start']);
    });

    it('externo apagado sai da lista de ligados no reload e não volta sozinho', async () => {
      external('foo', { page: 'page.js' }, { 'page.js': '' });
      const mgr = makeExt();
      await mgr.setDeveloperMode(true);
      await mgr.setEnabled('foo', true);
      fs.rmSync(path.join(externalDir, 'foo'), { recursive: true });
      await mgr.reload();
      assert.deepEqual(store.data.plugins.enabled, []);
      external('foo', { native: 'native.js', page: 'page.js' }, { 'native.js': tracked('start'), 'page.js': '' });
      await mgr.setDeveloperMode(false);
      await mgr.setDeveloperMode(true);
      assert.deepEqual(mgr.pagePlugins(), []);
      await mgr.reload();
      assert.deepEqual(log, []);
    });

    it('id ligado sem pasta é esquecido ao iniciar', () => {
      store.set('developer', { enabled: true });
      store.set('plugins', { enabled: ['fantasma'], settings: {} });
      makeExt();
      assert.deepEqual(store.data.plugins.enabled, []);
    });

    it('desligar o modo fecha a porta antes de parar os externos', async () => {
      external('lento', { native: 'native.js' }, {
        'native.js': nativeSource(`{ start() {}, stop() { return new Promise((r) => setTimeout(r, 300)); } }`),
      });
      external('baz', { native: 'native.js' }, { 'native.js': tracked('baz') });
      const mgr = makeExt();
      await mgr.setDeveloperMode(true);
      await mgr.setEnabled('lento', true);
      const off = mgr.setDeveloperMode(false);
      await new Promise((r) => setTimeout(r, 50));
      await assert.rejects(mgr.setEnabled('baz', true), { code: 'invalid' });
      await off;
      assert.deepEqual(store.data.plugins.enabled, []);
      assert.deepEqual(log, []);
    });

    it('safe mode não inicia externo ligado', async () => {
      external('ext', { native: 'native.js', page: 'page.js' }, { 'native.js': tracked('start'), 'page.js': '' });
      store.set('developer', { enabled: true });
      store.set('plugins', { enabled: ['ext'], settings: {} });
      const mgr = makeExt({ safeMode: true });
      await mgr.startAll();
      assert.deepEqual(log, []);
      assert.deepEqual(mgr.pagePlugins(), []);
    });
  });
});
