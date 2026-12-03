'use strict';

const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert');
const EventEmitter = require('node:events');
const path = require('node:path');
const { createWindowManager } = require('../../app/teamsty/main/window');

describe('teamsty window', () => {
  let created;
  let external;
  let manager;

  class FakeWindow extends EventEmitter {
    constructor(options) {
      super();
      this.options = options;
      this.focused = 0;
      this.destroyed = false;
      this.webContents = new EventEmitter();
      this.webContents.setWindowOpenHandler = (fn) => { this.openHandler = fn; };
      created.push(this);
    }
    loadFile(file) { this.loaded = file; return Promise.resolve(); }
    removeMenu() { this.menuRemoved = true; }
    focus() { this.focused++; }
    isMinimized() { return false; }
    restore() {}
    isDestroyed() { return this.destroyed; }
    close() { this.destroyed = true; this.emit('closed'); }
  }

  beforeEach(() => {
    created = [];
    external = [];
    manager = createWindowManager({ BrowserWindow: FakeWindow, shell: { openExternal: (u) => external.push(u) } });
  });

  it('segunda abertura só foca', () => {
    const parent = new EventEmitter();
    const first = manager.open(parent);
    const second = manager.open(parent);
    assert.strictEqual(first, second);
    assert.strictEqual(created.length, 1);
    assert.strictEqual(first.focused, 1);
    assert.strictEqual(manager.get(), first);
  });

  it('fechar o pai fecha a janela', () => {
    const parent = new EventEmitter();
    const win = manager.open(parent);
    parent.emit('closed');
    assert.strictEqual(win.destroyed, true);
    assert.strictEqual(manager.get(), null);
    manager.open(parent);
    assert.strictEqual(created.length, 2);
  });

  it('iframe só navega para painéis de plugin', () => {
    const win = manager.open(null);
    const navigate = (url, isMainFrame = false) => {
      let blocked = false;
      win.webContents.emit('will-frame-navigate', { url, isMainFrame, preventDefault: () => { blocked = true; } });
      return blocked;
    };
    assert.equal(navigate('https://exemplo.com/'), true);
    assert.equal(navigate('file:///etc/passwd'), true);
    assert.equal(navigate('teamsty-plugin://decor/options.html?profile=p1'), false);
    const from = (frameUrl, url) => {
      let blocked = false;
      win.webContents.emit('will-frame-navigate', { url, isMainFrame: false, frame: { url: frameUrl }, preventDefault: () => { blocked = true; } });
      return blocked;
    };
    assert.equal(from('teamsty-plugin://decor/popup.html', 'teamsty-plugin://decor/options.html?profile=p1'), false);
    assert.equal(from('teamsty-plugin://decor/popup.html', 'teamsty-plugin://outro/painel.html'), true, 'um painel não vira o de outro plugin');
    assert.equal(from('about:blank', 'teamsty-plugin://outro/painel.html'), false, 'a janela abre o painel num iframe novo');
    assert.equal(navigate('https://exemplo.com/', true), false, 'o quadro principal fica com o will-navigate');
  });

  it('janela sem menu', () => {
    assert.equal(manager.open(null).menuRemoved, true);
  });

  it('webPreferences isoladas', () => {
    const win = manager.open(null);
    const { webPreferences, width, height } = win.options;
    assert.deepStrictEqual([width, height], [860, 640]);
    assert.strictEqual(webPreferences.contextIsolation, true);
    assert.strictEqual(webPreferences.sandbox, true);
    assert.strictEqual(webPreferences.nodeIntegration, false);
    assert.strictEqual(webPreferences.preload, path.resolve(__dirname, '../../app/teamsty/settings-ui/preload.js'));
    assert.strictEqual(win.loaded, path.resolve(__dirname, '../../app/teamsty/settings-ui/index.html'));
  });

  it('navegação bloqueada', () => {
    const win = manager.open(null);
    let prevented = 0;
    win.webContents.emit('will-navigate', { preventDefault: () => prevented++ }, 'https://github.com/mayhmemo/teamsty');
    win.webContents.emit('will-navigate', { preventDefault: () => prevented++ }, 'file:///etc/passwd');
    assert.strictEqual(prevented, 2);
    assert.deepStrictEqual(win.openHandler({ url: 'https://github.com/x' }), { action: 'deny' });
    assert.deepStrictEqual(win.openHandler({ url: 'http://evil.test/' }), { action: 'deny' });
    assert.deepStrictEqual(external, ['https://github.com/mayhmemo/teamsty', 'https://github.com/x']);
  });
});
