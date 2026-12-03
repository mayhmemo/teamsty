'use strict';

const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert');
const EventEmitter = require('node:events');
const { registerIpc, CHANNELS } = require('../../app/teamsty/main/ipc');

describe('teamsty ipc', () => {
  let handlers;
  let calls;
  let service;
  let dialogResult;
  let window;
  let sent;
  let opened;
  const ipcMain = { handle: (channel, fn) => handlers.set(channel, fn) };
  const invoke = (channel, ...args) => handlers.get(channel)({ sender: {} }, ...args);

  beforeEach(() => {
    handlers = new Map();
    calls = [];
    sent = [];
    opened = [];
    dialogResult = { canceled: true, filePaths: [] };
    window = { isDestroyed: () => false, webContents: { send: (...a) => sent.push(a) } };
    const events = new EventEmitter();
    const record = (name, result) => (...args) => {
      calls.push([name, ...args]);
      return result;
    };
    service = {
      list: record('list', [{ id: 'file:a.css' }]),
      setEnabled: record('setEnabled'),
      move: record('move'),
      addUrl: async (url) => {
        calls.push(['addUrl', url]);
        if (url.includes('bad')) throw Object.assign(new Error('x'), { code: 'not-css' });
        return { id: 'url:1' };
      },
      refreshUrl: record('refreshUrl'),
      removeUrl: record('removeUrl'),
      importFile: record('importFile', { id: 'file:x.css' }),
      getQuickCss: record('getQuickCss', '.q{}'),
      setQuickCss: record('setQuickCss'),
      paths: () => ({ themesDir: '/themes', quickCssPath: '/q.css' }),
      on: (name, fn) => events.on(name, fn),
      emit: (name) => events.emit(name),
    };
    registerIpc({
      ipcMain,
      service,
      about: () => ({ version: '0.1.0', upstreamVersion: null, repository: 'mayhmemo/teamsty' }),
      shell: { openPath: async (p) => { opened.push(p); return ''; } },
      dialog: { showOpenDialog: async (...args) => { calls.push(['dialog', ...args]); return dialogResult; } },
      getWindow: () => window,
    });
  });

  it('registra todos os canais da tabela', () => {
    const expected = [
      'teamsty:themes:list', 'teamsty:themes:set-enabled', 'teamsty:themes:move', 'teamsty:themes:add-url',
      'teamsty:themes:refresh-url', 'teamsty:themes:remove-url', 'teamsty:themes:import-file',
      'teamsty:themes:open-folder', 'teamsty:quickcss:get', 'teamsty:quickcss:set', 'teamsty:about',
    ];
    assert.deepStrictEqual([...handlers.keys()].sort(), [...expected].sort());
    assert.deepStrictEqual([...CHANNELS].sort(), [...expected].sort());
  });

  it('set-enabled repassa (id, on)', async () => {
    await invoke('teamsty:themes:set-enabled', 'file:a.css', true);
    assert.deepStrictEqual(calls, [['setEnabled', 'file:a.css', true]]);
  });

  it('set-enabled com on não booleano lança e não chama o serviço', async () => {
    await assert.rejects(async () => invoke('teamsty:themes:set-enabled', 'file:a.css', 'yes'), TypeError);
    await assert.rejects(async () => invoke('teamsty:themes:set-enabled', 42, true), TypeError);
    assert.deepStrictEqual(calls, []);
  });

  it('move exige índice inteiro não negativo', async () => {
    await assert.rejects(async () => invoke('teamsty:themes:move', 'a', -1), TypeError);
    await assert.rejects(async () => invoke('teamsty:themes:move', 'a', 1.5), TypeError);
    await invoke('teamsty:themes:move', 'a', 0);
    assert.deepStrictEqual(calls, [['move', 'a', 0]]);
  });

  it('add-url devolve { ok:false, code } quando o serviço falha com código', async () => {
    assert.deepStrictEqual(await invoke('teamsty:themes:add-url', 'https://e.com/bad.css'), { ok: false, code: 'not-css' });
    assert.deepStrictEqual(await invoke('teamsty:themes:add-url', 'https://e.com/good.css'), { ok: true });
  });

  it('erro sem código vira { ok:false, code:"io" } sem caminho no log', async (t) => {
    const logged = [];
    t.mock.method(console, 'error', (...args) => logged.push(args.map(String).join(' ')));
    service.importFile = () => { throw Object.assign(new Error("EACCES: permission denied, copyfile '/home/fulano/x.css'"), { code: undefined }); };
    dialogResult = { canceled: false, filePaths: ['/home/fulano/x.css'] };
    assert.deepStrictEqual(await invoke('teamsty:themes:import-file'), { ok: false, code: 'io' });
    assert.ok(!logged.join('\n').includes('fulano'));
  });

  it('remove-url recusa id fora do formato url:', async () => {
    await assert.rejects(async () => invoke('teamsty:themes:remove-url', 'url:x/../../etc'), TypeError);
    await assert.rejects(async () => invoke('teamsty:themes:refresh-url', 'file:a.css'), TypeError);
    assert.deepStrictEqual(calls, []);
  });

  it('import-file cancelado não chama importFile', async () => {
    assert.deepStrictEqual(await invoke('teamsty:themes:import-file'), { ok: false, code: 'canceled' });
    assert.ok(!calls.some(([name]) => name === 'importFile'));
  });

  it('import-file escolhido importa o arquivo', async () => {
    dialogResult = { canceled: false, filePaths: ['/home/x/meu.css'] };
    assert.deepStrictEqual(await invoke('teamsty:themes:import-file'), { ok: true });
    const dialogCall = calls.find(([name]) => name === 'dialog');
    assert.strictEqual(dialogCall[1], window);
    assert.deepStrictEqual(dialogCall[2].filters, [{ name: 'CSS', extensions: ['css'] }]);
    assert.ok(calls.some(([name, p]) => name === 'importFile' && p === '/home/x/meu.css'));
  });

  it('quickcss:set exige texto e devolve o código de erro', async () => {
    await assert.rejects(async () => invoke('teamsty:quickcss:set', null), TypeError);
    service.setQuickCss = () => { throw Object.assign(new Error('big'), { code: 'too-large' }); };
    assert.deepStrictEqual(await invoke('teamsty:quickcss:set', 'x'), { ok: false, code: 'too-large' });
  });

  it('open-folder abre a pasta de temas', async () => {
    await invoke('teamsty:themes:open-folder');
    assert.deepStrictEqual(opened, ['/themes']);
  });

  it('changed é enviado à janela aberta', () => {
    service.emit('changed');
    assert.deepStrictEqual(sent, [['teamsty:themes:changed']]);
    window = null;
    service.emit('changed');
    assert.strictEqual(sent.length, 1);
  });
});

describe('teamsty plugin ipc', () => {
  const { registerPluginIpc, PLUGIN_CHANNELS } = require('../../app/teamsty/main/ipc');
  let handlers;
  let calls;
  let sent;
  let manager;
  let relaunched;
  let reloaded;
  let saved;
  let copied;
  let saveAnswer;
  const ipcMain = { handle: (ch, fn) => handlers.set(ch, fn) };
  const invoke = (ch, ...args) => handlers.get(ch)({ sender: {} }, ...args);

  beforeEach(() => {
    handlers = new Map();
    calls = [];
    sent = [];
    relaunched = [];
    reloaded = 0;
    saved = [];
    copied = [];
    saveAnswer = { canceled: false, filePath: '/tmp/x/chave.json' };
    const events = new EventEmitter();
    manager = {
      list: () => [{ id: 'alfa', hasPanel: false }, { id: 'decor', hasPanel: true }],
      call: async (id, method, args, opts) => {
        calls.push(['call', id, method, args, opts]);
        if (method === 'aviso') throw Object.assign(new Error('Senha incorreta.'), { code: 'user' });
        if (method === 'quebra') throw Object.assign(new Error('/caminho'), { code: 'plugin-error' });
        return 42;
      },
      setEnabled: async (...a) => { calls.push(['setEnabled', ...a]); },
      setSetting: (id, key, value) => {
        calls.push(['setSetting', id, key, value]);
        if (value === 'ruim') throw Object.assign(new Error('x'), { code: 'invalid' });
      },
      on: (n, fn) => events.on(n, fn),
      emit: (n) => events.emit(n),
    };
    const page = { isDestroyed: () => false, reload: () => reloaded++ };
    registerPluginIpc({
      ipcMain,
      manager,
      pages: { all: () => [page, page], liveProfiles: () => [{ key: 'default', profileId: null }, { key: 'p1', profileId: 'p1' }, { key: 'p2', profileId: 'p2' }] },
      profiles: { list: () => [{ id: 'p1', name: 'Trabalho' }] },
      dialog: { showSaveDialog: async (_win, opts) => { saved.push(['dialog', opts.defaultPath]); return saveAnswer; } },
      clipboard: { writeText: (t) => copied.push(t) },
      writeFile: async (file, text) => saved.push(['write', file, text]),
      safeMode: { active: true, reason: 'flag', exitArgs: () => ['--x'], markHealthy: () => calls.push(['healthy']) },
      app: { relaunch: (o) => relaunched.push(o), exit: (c) => relaunched.push(['exit', c]) },
      general: { get: () => ({ msteams: false }), setMsteams: (on) => calls.push(['msteams', on]) },
      getWindow: () => ({ isDestroyed: () => false, webContents: { send: (...a) => sent.push(a) } }),
    });
  });

  it('registra os canais novos', () => {
    const expected = ['teamsty:plugins:list', 'teamsty:plugins:set-enabled', 'teamsty:plugins:set-setting', 'teamsty:plugins:reload-teams',
      'teamsty:general:get', 'teamsty:general:set-msteams', 'teamsty:safe-mode:get', 'teamsty:safe-mode:exit',
      'teamsty:plugins:panel-profiles', 'teamsty:plugins:panel-call', 'teamsty:plugins:save-file', 'teamsty:plugins:copy-text'];
    assert.deepStrictEqual([...handlers.keys()].sort(), [...expected].sort());
    assert.deepStrictEqual([...PLUGIN_CHANNELS].sort(), [...expected].sort());
  });

  it('set-enabled valida e repassa', async () => {
    await assert.rejects(async () => invoke('teamsty:plugins:set-enabled', 'alfa', 'sim'), TypeError);
    await invoke('teamsty:plugins:set-enabled', 'alfa', true);
    assert.deepStrictEqual(calls, [['setEnabled', 'alfa', true]]);
  });

  it('set-setting inválido devolve invalid', async () => {
    assert.deepStrictEqual(await invoke('teamsty:plugins:set-setting', 'alfa', 'txt', 'ruim'), { ok: false, code: 'invalid' });
    assert.deepStrictEqual(await invoke('teamsty:plugins:set-setting', 'alfa', 'txt', 'bom'), { ok: true });
    await assert.rejects(async () => invoke('teamsty:plugins:set-setting', 'alfa', 3, 'x'), TypeError);
  });

  it('set-msteams exige boolean', async () => {
    await assert.rejects(async () => invoke('teamsty:general:set-msteams', 'true'), TypeError);
    await invoke('teamsty:general:set-msteams', true);
    assert.deepStrictEqual(calls, [['msteams', true]]);
    assert.deepStrictEqual(await invoke('teamsty:general:get'), { msteams: false });
  });

  it('panel-profiles nomeia pelos perfis do upstream e chama a raiz de Conta principal', async () => {
    assert.deepStrictEqual(await invoke('teamsty:plugins:panel-profiles', 'decor'), [
      { key: 'default', name: 'Conta principal' },
      { key: 'p1', name: 'Trabalho' },
      { key: 'p2', name: 'Conta principal' },
    ]);
  });

  it('panel-call usa source panel e o perfil pedido', async () => {
    assert.deepStrictEqual(await invoke('teamsty:plugins:panel-call', 'decor', 'p1', 'keyInfo', [{}]), { ok: true, value: 42 });
    assert.deepStrictEqual(calls, [['call', 'decor', 'keyInfo', [{}], { profileKey: 'p1', source: 'panel' }]]);
    assert.deepStrictEqual(await invoke('teamsty:plugins:panel-call', 'decor', 'p1', 'aviso', []), { ok: false, code: 'user', message: 'Senha incorreta.' });
    assert.deepStrictEqual(await invoke('teamsty:plugins:panel-call', 'decor', 'p1', 'quebra', []), { ok: false, code: 'plugin-error' });
  });

  it('panel-call recusa plugin sem painel e perfil desconhecido', async () => {
    assert.deepStrictEqual(await invoke('teamsty:plugins:panel-call', 'alfa', 'default', 'x', []), { ok: false, code: 'invalid' });
    assert.deepStrictEqual(await invoke('teamsty:plugins:panel-call', 'decor', 'p9', 'x', []), { ok: false, code: 'invalid' });
    await assert.rejects(async () => invoke('teamsty:plugins:panel-call', 'decor', 'p1', 'x', 'nao-lista'), TypeError);
    assert.deepStrictEqual(calls, []);
  });

  it('save-file pergunta onde salvar e grava; cancelar não grava', async () => {
    assert.deepStrictEqual(await invoke('teamsty:plugins:save-file', '../../chave.json', '{}'), { ok: true, saved: true });
    assert.deepStrictEqual(saved, [['dialog', 'chave.json'], ['write', '/tmp/x/chave.json', '{}']]);
    saveAnswer = { canceled: true };
    assert.deepStrictEqual(await invoke('teamsty:plugins:save-file', 'chave.json', '{}'), { ok: true, saved: false });
    assert.equal(saved.length, 3);
  });

  it('copy-text copia e recusa texto enorme', async () => {
    await invoke('teamsty:plugins:copy-text', 'abc');
    assert.deepStrictEqual(copied, ['abc']);
    await assert.rejects(async () => invoke('teamsty:plugins:copy-text', 'x'.repeat(100_001)), TypeError);
  });

  it('reload-teams recarrega cada página', async () => {
    await invoke('teamsty:plugins:reload-teams');
    assert.equal(reloaded, 2);
  });

  it('changed do manager chega à janela', () => {
    manager.emit('changed');
    assert.deepStrictEqual(sent, [['teamsty:plugins:changed']]);
  });

  it('safe-mode:exit reinicia sem a flag', async () => {
    assert.deepStrictEqual(await invoke('teamsty:safe-mode:get'), { active: true, reason: 'flag' });
    await invoke('teamsty:safe-mode:exit');
    assert.deepStrictEqual(relaunched, [{ args: ['--x'] }, ['exit', 0]]);
    assert.deepStrictEqual(calls, [['healthy']]);
  });
});
