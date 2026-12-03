'use strict';

const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createDocument } = require('./teamstyFakeDom');
const { createSharedObserver } = require('../../app/teamsty/page/observer');
const { createLoader } = require('../../app/teamsty/page/loader');
const { mountButton } = require('../../app/teamsty/page/button');

describe('teamsty page loader', () => {
  let dom;
  let sent;
  let log;
  let modules;
  let loader;
  const ipc = { invoke: async () => ({ ok: true }), send: (...a) => sent.push(a) };
  const p = (id, extra = {}) => ({ id, dir: `/p/${id}`, page: `/p/${id}/page.js`, styles: [], assetsDirs: [], frames: 'main', values: {}, ...extra });

  beforeEach(() => {
    dom = createDocument();
    sent = [];
    log = [];
    modules = {};
    const observer = createSharedObserver({ document: dom.document, MutationObserver: dom.MutationObserver });
    loader = createLoader({
      ipc,
      document: dom.document,
      observer,
      requireFn: (file) => { if (!modules[file]) throw new Error('missing'); return modules[file]; },
      clearRequire: (dir) => log.push(`clear ${path.basename(dir)}`),
    });
  });

  const mod = (id, impl = {}) => {
    modules[`/p/${id}/page.js`] = {
      start: (ctx) => { log.push(`start ${id}`); return impl.start?.(ctx); },
      stop: () => { log.push(`stop ${id}`); return impl.stop?.(); },
    };
  };

  it('apply inicia plugins novos e para os removidos', async () => {
    mod('a');
    mod('b');
    await loader.apply([p('a'), p('b')]);
    await loader.apply([p('b')]);
    assert.deepEqual(log, ['start a', 'start b', 'stop a', 'clear a']);
  });

  it('start que lança avisa teamsty:page:error e não impede os outros', async () => {
    mod('a', { start: () => { throw new Error('x'); } });
    mod('b');
    await loader.apply([p('a', { styles: ['.a{}'] }), p('b'), p('c')]);
    assert.deepEqual(sent, [['teamsty:page:error', 'a'], ['teamsty:page:error', 'c']]);
    assert.ok(log.includes('start b'));
    assert.equal(dom.document.querySelector('[data-teamsty-plugin="a"]'), null);
    await loader.apply([p('a', { styles: ['.a{}'] }), p('b'), p('c')]);
    assert.equal(sent.length, 2, 'não tenta de novo um plugin que já falhou');
  });

  it('revision nova reinicia o plugin', async () => {
    mod('a');
    await loader.apply([p('a', { revision: 0 })]);
    await loader.apply([p('a', { revision: 1 })]);
    assert.deepEqual(log, ['start a', 'stop a', 'clear a', 'start a']);
  });

  it('mesma revision não reinicia', async () => {
    mod('a');
    await loader.apply([p('a', { revision: 2 })]);
    await loader.apply([p('a', { revision: 2, values: { x: 1 } })]);
    await loader.apply([p('a')]);
    await loader.apply([p('a', { revision: 0 })]);
    assert.deepEqual(log, ['start a', 'stop a', 'clear a', 'start a']);
  });

  it('plugin que falhou tenta de novo com revision nova', async () => {
    let fail = true;
    mod('a', { start: () => { if (fail) throw new Error('x'); } });
    await loader.apply([p('a', { revision: 0 })]);
    await loader.apply([p('a', { revision: 0 })]);
    fail = false;
    await loader.apply([p('a', { revision: 1 })]);
    assert.deepEqual(log, ['start a', 'clear a', 'start a']);
    assert.deepEqual(sent, [['teamsty:page:error', 'a']]);
  });

  it('start que nunca termina falha por tempo e não trava os outros', async () => {
    const observer = createSharedObserver({ document: dom.document, MutationObserver: dom.MutationObserver });
    const slow = createLoader({
      ipc,
      document: dom.document,
      observer,
      requireFn: (file) => modules[file],
      clearRequire: () => {},
      startTimeoutMs: 20,
    });
    mod('a', { start: () => new Promise(() => {}) });
    mod('b');
    await slow.apply([p('a', { styles: ['.a{}'] }), p('b')]);
    assert.deepEqual(sent, [['teamsty:page:error', 'a']]);
    assert.ok(log.includes('start b'));
    assert.equal(dom.document.querySelector('[data-teamsty-plugin="a"]'), null);
    mod('c', { stop: () => new Promise(() => {}) });
    await slow.apply([p('b'), p('c', { styles: ['.c{}'] })]);
    await slow.apply([p('b')]);
    assert.equal(dom.document.querySelector('[data-teamsty-plugin="c"]'), null, 'stop que trava não impede a limpeza');
  });

  it('religar não duplica estilo', async () => {
    mod('a');
    const withStyle = p('a', { styles: ['.a{}'], page: null });
    await loader.apply([withStyle]);
    await loader.apply([withStyle]);
    assert.equal(dom.document.querySelectorAll('[data-teamsty-plugin="a"]').length, 1);
    await loader.apply([]);
    await loader.apply([withStyle]);
    assert.equal(dom.document.querySelectorAll('[data-teamsty-plugin="a"]').length, 1);
  });

  it('values novos chegam no onChange', async () => {
    const got = [];
    mod('a', { start: (ctx) => { ctx.settings.onChange((v) => got.push(v.n)); } });
    await loader.apply([p('a', { values: { n: 1 } })]);
    await loader.apply([p('a', { values: { n: 1 } })]);
    await loader.apply([p('a', { values: { n: 2 } })]);
    assert.deepEqual(got, [2]);
  });

  it('dispatch entrega evento só ao plugin certo', async () => {
    const got = [];
    mod('a', { start: (ctx) => { ctx.native.on('ping', (d) => got.push(['a', d])); } });
    mod('b', { start: (ctx) => { ctx.native.on('ping', (d) => got.push(['b', d])); } });
    await loader.apply([p('a'), p('b')]);
    loader.dispatch({ pluginId: 'b', event: 'ping', data: 1 });
    loader.dispatch({ pluginId: 'zulu', event: 'ping', data: 2 });
    assert.deepEqual(got, [['b', 1]]);
  });

  it('erro num callback de observe marca o plugin', async () => {
    mod('a', { start: (ctx) => { ctx.observe('.av', () => { throw new Error('x'); }); } });
    await loader.apply([p('a')]);
    dom.document.body.appendChild(dom.el('i', { class: 'av' }));
    await dom.flush();
    assert.deepEqual(sent, [['teamsty:page:error', 'a']]);
  });

  it('stopAll para todos', async () => {
    mod('a');
    await loader.apply([p('a')]);
    await loader.stopAll();
    assert.deepEqual(log, ['start a', 'stop a', 'clear a']);
  });
});

describe('teamsty page button', () => {
  let dom;
  let observer;
  let ticks;
  beforeEach(() => {
    dom = createDocument();
    observer = createSharedObserver({ document: dom.document, MutationObserver: dom.MutationObserver });
    ticks = [];
  });
  const bar = () => {
    const more = dom.el('button', { 'data-tid': 'more-options-header' });
    const slot = dom.el('div', { 'data-tid': 'titlebar-end-slot' }, [dom.el('div', {}, [more]), dom.el('div', { class: 'me' })]);
    dom.document.body.appendChild(slot);
    return slot;
  };
  const mount = (onClick = () => {}) => mountButton({ document: dom.document, observer, onClick, setInterval: (fn) => { ticks.push(fn); return 1; }, clearInterval: () => {} });

  it('botão entra antes do more-options e volta se for removido', async () => {
    const slot = bar();
    let clicks = 0;
    mount(() => clicks++);
    const button = dom.document.getElementById('teamsty-open-button');
    assert.ok(button);
    assert.equal(slot.children[0], button);
    assert.equal(button.getAttribute('aria-label'), 'Teamsty');
    button.click();
    assert.equal(clicks, 1);
    button.remove();
    ticks.forEach((t) => t());
    assert.equal(slot.children[0].id, 'teamsty-open-button');
    assert.equal(dom.document.querySelectorAll('#teamsty-open-button').length, 1);
  });

  it('botão chega quando a barra aparece depois', async () => {
    mount();
    assert.equal(dom.document.getElementById('teamsty-open-button'), null);
    bar();
    await dom.flush();
    assert.ok(dom.document.getElementById('teamsty-open-button'));
  });

  it('botão não lança sem a barra e off remove', () => {
    const off = mount();
    assert.doesNotThrow(() => ticks.forEach((t) => t()));
    bar();
    ticks.forEach((t) => t());
    off();
    assert.equal(dom.document.getElementById('teamsty-open-button'), null);
    assert.equal(dom.document.getElementById('teamsty-button-style'), null);
  });
});

describe('teamsty page init', () => {
  it('init roda uma vez só e repassa eventos', async () => {
    const modPath = require.resolve('../../app/teamsty/page');
    delete require.cache[modPath];
    const page = require(modPath);
    const dom = createDocument();
    const calls = [];
    const listeners = {};
    const ipc = {
      invoke: async (ch) => { calls.push(ch); return { safeMode: false, plugins: [] }; },
      send: (...a) => calls.push(a),
      on: (ch, fn) => { listeners[ch] = fn; },
    };
    const deps = { ipc, document: dom.document, MutationObserver: dom.MutationObserver, hostname: 'teams.microsoft.com' };
    await page.init({}, deps);
    await page.init({}, deps);
    assert.deepEqual(calls, ['teamsty:page:hello']);
    assert.deepEqual(Object.keys(listeners).sort(), ['teamsty:page:event', 'teamsty:page:plugins']);
  });

  it('hello tenta de novo se o processo principal ainda não respondeu', async () => {
    const modPath = require.resolve('../../app/teamsty/page');
    delete require.cache[modPath];
    const page = require(modPath);
    const dom = createDocument();
    let tries = 0;
    const applied = [];
    const ipc = {
      invoke: async () => {
        tries++;
        if (tries < 3) throw new Error("No handler registered for 'teamsty:page:hello'");
        return { safeMode: false, plugins: [{ id: 'zz', page: null, styles: ['.zz{}'], values: {} }] };
      },
      send: () => {},
      on: () => {},
    };
    await page.init({}, { ipc, document: dom.document, MutationObserver: dom.MutationObserver, hostname: 'teams.microsoft.com', retryDelayMs: 1 });
    assert.equal(tries, 3);
    applied.push(dom.document.querySelectorAll('[data-teamsty-plugin="zz"]').length);
    assert.deepEqual(applied, [1]);
  });

  for (const [splash, expected] of [[true, 1], [false, 0], [undefined, 1]]) {
    it(`coelho da abertura com hello.splash = ${splash}`, async () => {
      const modPath = require.resolve('../../app/teamsty/page');
      delete require.cache[modPath];
      const page = require(modPath);
      const dom = createDocument();
      dom.document.body.appendChild(dom.el('div', { class: 'logo-wrapper' }, [dom.el('div', { class: 'logo-container' })]));
      const ipc = { invoke: async () => ({ safeMode: true, plugins: [], splash }), send: () => {}, on: () => {} };
      await page.init({}, { ipc, document: dom.document, MutationObserver: dom.MutationObserver, hostname: 'teams.microsoft.com' });
      assert.equal(dom.document.querySelectorAll('svg.teamsty-splash').length, expected);
    });
  }

  it('todo arquivo da página é strict', () => {
    const dir = path.join(__dirname, '..', '..', 'app', 'teamsty', 'page');
    for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.js'))) {
      assert.match(fs.readFileSync(path.join(dir, file), 'utf8'), /^"use strict";/, file);
    }
  });
});
