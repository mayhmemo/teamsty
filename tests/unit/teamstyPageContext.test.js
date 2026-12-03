'use strict';

const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { createDocument } = require('./teamstyFakeDom');
const { createSharedObserver } = require('../../app/teamsty/page/observer');
const { createPageContext } = require('../../app/teamsty/page/context');

describe('teamsty shared observer', () => {
  let dom;
  let observer;
  let errors;
  beforeEach(() => {
    dom = createDocument();
    errors = [];
    observer = createSharedObserver({ document: dom.document, MutationObserver: dom.MutationObserver, onError: (sel, err) => errors.push([sel, err.message]) });
  });

  it('observe pega elementos existentes e novos, uma vez cada', async () => {
    const { document, el } = dom;
    const existing = el('span', { class: 'av' });
    document.body.appendChild(existing);
    const seen = [];
    observer.observe('.av', (e) => seen.push(e));
    assert.deepEqual(seen, [existing]);
    const inner = el('span', { class: 'av' });
    const wrapper = el('div', {}, [inner]);
    document.body.appendChild(wrapper);
    document.body.appendChild(existing);
    await dom.flush();
    assert.deepEqual(seen, [existing, inner]);
  });

  it('off para de chamar e desliga o MutationObserver quando ninguém observa', async () => {
    const seen = [];
    const off1 = observer.observe('.a', (e) => seen.push(e));
    const off2 = observer.observe('.b', () => {});
    assert.equal(dom.observerCount(), 1);
    off1();
    dom.document.body.appendChild(dom.el('i', { class: 'a' }));
    await dom.flush();
    assert.deepEqual(seen, []);
    off2();
    assert.equal(dom.observerCount(), 0);
  });

  it('erro no callback vai para onError e não para os outros', async () => {
    const seen = [];
    observer.observe('.a', () => { throw new Error('ruim'); });
    observer.observe('.a', (e) => seen.push(e));
    dom.document.body.appendChild(dom.el('i', { class: 'a' }));
    await dom.flush();
    assert.equal(seen.length, 1);
    assert.deepEqual(errors, [['.a', 'ruim']]);
  });
});

describe('teamsty page context', () => {
  let dom;
  let invoked;
  let errors;
  let page;
  const dir = path.resolve('/plugins/alfa');
  const files = { [path.join(dir, 'img', 'a.png')]: Buffer.from('PNG') };
  const plugin = { id: 'alfa', dir, assetsDirs: [path.join(dir, 'img')], values: { n: 1 } };

  beforeEach(() => {
    dom = createDocument();
    invoked = [];
    errors = [];
    const ipc = {
      invoke: async (...args) => {
        invoked.push(args);
        if (args[2] === 'aviso') return { ok: false, code: 'user', message: 'Abra o Teams.' };
        return args[2] === 'bad' ? { ok: false, code: 'not-available' } : { ok: true, value: args[3].length };
      },
    };
    const observer = createSharedObserver({ document: dom.document, MutationObserver: dom.MutationObserver, onError: () => {} });
    page = createPageContext({
      plugin,
      ipc,
      document: dom.document,
      observer,
      readFile: (p) => { if (!files[p]) throw new Error('ENOENT'); return files[p]; },
      realpath: (p) => p,
      onError: (id) => errors.push(id),
    });
  });

  it('injectCSS cria style marcado e remove', () => {
    const remove = page.ctx.injectCSS('.x{}');
    const style = dom.document.querySelector('[data-teamsty-plugin="alfa"]');
    assert.equal(style.tagName, 'STYLE');
    assert.equal(style.textContent, '.x{}');
    remove();
    assert.equal(dom.document.querySelector('[data-teamsty-plugin="alfa"]'), null);
  });

  it('assetUrl gera data: URL e recusa ../', () => {
    assert.equal(page.ctx.assetUrl('img/a.png'), `data:image/png;base64,${Buffer.from('PNG').toString('base64')}`);
    assert.throws(() => page.ctx.assetUrl('../beta/img/a.png'));
    assert.throws(() => page.ctx.assetUrl('page.js'));
    assert.throws(() => page.ctx.assetUrl('img/b.png'));
  });

  it('native.call devolve o valor e rejeita com code', async () => {
    assert.equal(await page.ctx.native.call('soma', 1, 2), 2);
    assert.deepEqual(invoked[0], ['teamsty:page:call', 'alfa', 'soma', [1, 2]]);
    await assert.rejects(page.ctx.native.call('bad'), { code: 'not-available' });
  });

  it('native.call rejeita com a mensagem do usuário', async () => {
    await assert.rejects(page.ctx.native.call('aviso'), (err) => err.code === 'user' && err.message === 'Abra o Teams.');
  });

  it('native.on e settings recebem eventos', () => {
    const got = [];
    const off = page.ctx.native.on('ping', (d) => got.push(d));
    page.emit('ping', 1);
    page.emit('outro', 2);
    off();
    page.emit('ping', 3);
    assert.deepEqual(got, [1]);
    const vals = [];
    page.ctx.settings.onChange((v) => vals.push(v.n));
    page.settingsChanged({ n: 2 });
    assert.deepEqual(page.ctx.settings.get(), { n: 2 });
    assert.deepEqual(vals, [2]);
  });

  it('erro em listener de evento vai para onError', () => {
    page.ctx.native.on('ping', () => { throw new Error('x'); });
    assert.doesNotThrow(() => page.emit('ping'));
    assert.deepEqual(errors, ['alfa']);
  });

  it('dispose remove tudo', async () => {
    page.ctx.injectCSS('.x{}');
    const seen = [];
    page.ctx.observe('.av', (e) => seen.push(e));
    const events = [];
    page.ctx.native.on('ping', (d) => events.push(d));
    page.ctx.settings.onChange(() => events.push('settings'));
    page.dispose();
    assert.equal(dom.document.querySelector('[data-teamsty-plugin="alfa"]'), null);
    assert.equal(dom.observerCount(), 0);
    dom.document.body.appendChild(dom.el('i', { class: 'av' }));
    await dom.flush();
    page.emit('ping', 1);
    page.settingsChanged({ n: 9 });
    assert.deepEqual(seen, []);
    assert.deepEqual(events, []);
  });

  it('depois do dispose, injectCSS e native.on não deixam sobras', () => {
    page.dispose();
    const remove = page.ctx.injectCSS('.tarde{}');
    assert.equal(dom.document.querySelector('[data-teamsty-plugin="alfa"]'), null);
    assert.doesNotThrow(remove);
    const events = [];
    page.ctx.native.on('ping', (d) => events.push(d));
    page.emit('ping', 1);
    assert.deepEqual(events, []);
  });
});
