'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { validateIpcChannel, isSenderAllowed } = require('../../app/security/ipcValidator');

const APP_DIR = path.resolve(__dirname, '..', '..', 'app');
const from = (url) => ({ senderFrame: { url } });

describe('teamsty seams', () => {
  describe('IPC', () => {
    it('validateIpcChannel aceita teamsty:ping', () => {
      assert.equal(validateIpcChannel('teamsty:ping', {}), true);
    });

    for (const channel of ['teamsty', 'teamstyx:ping', 'TEAMSTY:ping', 'teamsty:', 'teamsty:Ping']) {
      it(`validateIpcChannel rejeita ${JSON.stringify(channel)}`, (t) => {
        t.mock.method(console, 'warn', () => {});
        assert.equal(validateIpcChannel(channel, {}), false);
      });
    }

    it('validateIpcChannel sanitiza payload de teamsty:*', () => {
      const payload = JSON.parse('{"safe": 1, "__proto__": {"polluted": true}}');
      assert.equal(validateIpcChannel('teamsty:ping', payload), true);
      assert.equal(Object.hasOwn(payload, '__proto__'), false);
      assert.equal(payload.safe, 1);
    });
    it('isSenderAllowed recusa teamsty:themes:list vindo do Teams', () => {
      assert.equal(isSenderAllowed('teamsty:themes:list', from('https://teams.microsoft.com/v2/')), false);
    });

    it('isSenderAllowed aceita teamsty:themes:list vindo de página do app', () => {
      const url = pathToFileURL(path.join(APP_DIR, 'teamsty', 'settings-ui', 'index.html')).href;
      assert.equal(isSenderAllowed('teamsty:themes:list', from(url)), true);
    });

    it('isSenderAllowed recusa teamsty:themes:list de arquivo fora do app', () => {
      assert.equal(isSenderAllowed('teamsty:themes:list', from('file:///tmp/x.html')), false);
    });

    it('isSenderAllowed aceita teamsty:page:ping de qualquer frame', () => {
      assert.equal(isSenderAllowed('teamsty:page:ping', from('https://teams.microsoft.com/v2/')), true);
    });

    it('isSenderAllowed recusa frame descartado', () => {
      const event = { get senderFrame() { throw new Error('disposed'); } };
      assert.equal(isSenderAllowed('teamsty:themes:list', event), false);
    });
  });

  describe('stubs', () => {
    it('teamstyMainInit não lança com argumentos mínimos', () => {
      const hooks = require('../../app/teamsty/main/hooks');
      const error = console.error;
      console.error = () => {};
      try {
        assert.doesNotThrow(() => hooks.teamstyMainInit({ app: {}, ipcMain: {}, config: {} }));
      } finally {
        console.error = error;
      }
    });

    it('guard não registra mensagem com caminho do usuário', () => {
      const hooks = require('../../app/teamsty/main/hooks');
      const logged = [];
      const error = console.error;
      console.error = (...args) => logged.push(args.map((a) => (a instanceof Error ? a.stack : String(a))).join(' '));
      try {
        hooks.teamstyMainInit({ app: { getPath() { throw Object.assign(new Error("ENOENT '/home/fulano/.config'"), { code: 'ENOENT' }); } }, ipcMain: {}, config: {} });
      } finally {
        console.error = error;
      }
      assert.equal(logged.length, 1);
      assert.ok(!logged[0].includes('fulano'), logged[0]);
      assert.ok(logged[0].includes('ENOENT'));
    });

    it('teamstyOpenWindow não lança fora do Electron', () => {
      const hooks = require('../../app/teamsty/main/hooks');
      const error = console.error;
      console.error = () => {};
      try {
        assert.doesNotThrow(() => hooks.teamstyOpenWindow(null));
      } finally {
        console.error = error;
      }
    });

    it('frames.onFrameLoaded não lança com argumentos mínimos', () => {
      const frames = require('../../app/teamsty/main/frames');
      assert.doesNotThrow(() => frames.onFrameLoaded({}, { profileId: null }));
    });

    it('page.init não lança com argumentos mínimos', () => {
      const page = require('../../app/teamsty/page');
      assert.doesNotThrow(() => page.init({}));
    });
  });

  describe('ganchos', () => {
    it('um erro do Teamsty no gancho frames não propaga para o upstream', (t) => {
      const frames = require('../../app/teamsty/main/frames');
      t.mock.method(frames, 'onFrameLoaded', () => { throw new Error('boom'); });
      t.mock.method(console, 'error', () => {});
      const { teamstyFrameLoaded } = require('../../app/teamsty/main/hooks');
      assert.doesNotThrow(() => teamstyFrameLoaded({}, { profileId: null }));
      assert.equal(console.error.mock.callCount(), 1);
    });
  });
});

describe('teamsty menu', () => {
  it('appMenu tem o item Teamsty… que abre a janela', () => {
    const hooksPath = require.resolve('../../app/teamsty/main/hooks');
    const hooks = require(hooksPath);
    const original = hooks.teamstyOpenWindow;
    const opened = [];
    hooks.teamstyOpenWindow = (win) => opened.push(win);
    try {
      const appMenu = require('../../app/menus/appMenu');
      const window = { id: 'main' };
      const Menus = new Proxy(
        { window, configGroup: { startupConfig: {} }, profilesManager: null },
        { get: (target, key) => (key in target ? target[key] : () => undefined) },
      );
      const items = appMenu(Menus).submenu;
      const labels = items.map((i) => i.label);
      const index = labels.indexOf('Teamsty…');
      assert.ok(index > -1, `labels: ${labels.join(', ')}`);
      assert.strictEqual(index, labels.indexOf('Return to Teams') + 1);
      assert.strictEqual(items[index].accelerator, 'CmdOrCtrl+Shift+,');
      items[index].click();
      assert.deepStrictEqual(opened, [window]);
    } finally {
      hooks.teamstyOpenWindow = original;
    }
  });
});
