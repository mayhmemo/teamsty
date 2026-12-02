'use strict';

// The Teams window has contextIsolation off: page script runs first and can
// add properties to Object.prototype. Nothing in Teamsty's page side may read
// an option, a module export or a reply field that is not an own property.

const { describe, it, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createDocument } = require('./teamstyFakeDom');
const { createSharedObserver } = require('../../app/teamsty/page/observer');
const { createLoader } = require('../../app/teamsty/page/loader');

const POLLUTED = ['ipc', 'requireFn', 'clearRequire', 'readFile', 'realpath', 'onError', 'start', 'stop', 'safeMode', 'plugins', 'hostname', 'document', 'MutationObserver'];

function pollute(values) {
  for (const [key, value] of Object.entries(values)) {
    Object.defineProperty(Object.prototype, key, { value, configurable: true, writable: true });
  }
}

function freshInit() {
  const modPath = require.resolve('../../app/teamsty/page');
  delete require.cache[modPath];
  return require(modPath).init;
}

describe('teamsty page side ignores Object.prototype', () => {
  afterEach(() => {
    for (const key of POLLUTED) delete Object.prototype[key];
  });

  it('o loader não usa requireFn herdado do protótipo', async () => {
    const dom = createDocument();
    const evil = [];
    pollute({ requireFn: (file) => { evil.push(file); return {}; } });
    const observer = createSharedObserver({ document: dom.document, MutationObserver: dom.MutationObserver });
    const loader = createLoader({ ipc: { invoke: async () => ({}), send() {} }, document: dom.document, observer });
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'teamsty-harden-'));
    fs.writeFileSync(path.join(dir, 'page.js'), '"use strict"; module.exports = {};');
    try {
      await loader.apply([{ id: 'a', dir, page: path.join(dir, 'page.js'), styles: [], assetsDirs: [], frames: 'main', values: {} }]);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
    assert.deepEqual(evil, []);
  });

  it('start herdado do protótipo não é chamado', async () => {
    const dom = createDocument();
    const observer = createSharedObserver({ document: dom.document, MutationObserver: dom.MutationObserver });
    const modules = { '/p/a/page.js': {} };
    const loader = createLoader({ ipc: { invoke: async () => ({}), send() {} }, document: dom.document, observer, requireFn: (f) => modules[f] });
    const evil = [];
    pollute({ start() { evil.push('start'); }, stop() { evil.push('stop'); } });
    await loader.apply([{ id: 'a', dir: '/p/a', page: '/p/a/page.js', styles: [], assetsDirs: [], frames: 'main', values: {} }]);
    await loader.apply([]);
    assert.deepEqual(evil, []);
  });

  it('o loader recusa página fora da pasta do plugin', async () => {
    const dom = createDocument();
    const observer = createSharedObserver({ document: dom.document, MutationObserver: dom.MutationObserver });
    const required = [];
    const sent = [];
    const loader = createLoader({ ipc: { invoke: async () => ({}), send: (...a) => sent.push(a) }, document: dom.document, observer, requireFn: (f) => { required.push(f); return {}; } });
    await loader.apply([
      { id: 'a', dir: '/p/a', page: 'child_process', styles: [], assetsDirs: [], frames: 'main', values: {} },
      { id: 'b', dir: '/p/b', page: '/p/b/../a/x.js', styles: [], assetsDirs: [], frames: 'main', values: {} },
    ]);
    assert.deepEqual(required, []);
    assert.deepEqual(sent, [['teamsty:page:error', 'a'], ['teamsty:page:error', 'b']]);
  });

  it('init não usa ipc herdado do protótipo', async () => {
    const init = freshInit();
    const dom = createDocument();
    const evil = [];
    pollute({ ipc: { invoke: async (ch) => { evil.push(ch); return {}; }, send: (ch) => evil.push(ch), on() {} } });
    await init({}, { document: dom.document, MutationObserver: dom.MutationObserver, hostname: 'teams.microsoft.com', retryDelayMs: 1 });
    assert.deepEqual(evil, []);
  });

  it('init não roda fora dos hosts do Teams', async () => {
    const init = freshInit();
    const dom = createDocument();
    const calls = [];
    const ipc = { invoke: async (ch) => { calls.push(ch); return { safeMode: false, plugins: [] }; }, send: (ch) => calls.push(ch), on() {} };
    await init({}, { ipc, document: dom.document, MutationObserver: dom.MutationObserver, hostname: 'login.empresa.example' });
    assert.deepEqual(calls, []);
    assert.equal(dom.document.getElementById('teamsty-open-button'), null);
  });
});

describe('teamsty plugin page files', () => {
  it('a parte de página de todo plugin oficial é strict', () => {
    const dir = path.join(__dirname, '..', '..', 'app', 'teamsty', 'plugins');
    for (const id of fs.readdirSync(dir)) {
      const file = path.join(dir, id, 'page.js');
      if (fs.existsSync(file)) assert.match(fs.readFileSync(file, 'utf8'), /^"use strict";/, id);
    }
  });
});
