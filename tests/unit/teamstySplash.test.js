'use strict';

const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { createDocument } = require('./teamstyFakeDom');
const { createSharedObserver } = require('../../app/teamsty/page/observer');
const { mountSplash, SPLASH_CSS } = require('../../app/teamsty/page/splash');
const { readSplashSetting, setSplashEnabled } = require('../../app/teamsty/main/splashSetting');

describe('teamsty splash (coelho na abertura)', () => {
  let dom;
  let observer;
  beforeEach(() => {
    dom = createDocument();
    observer = createSharedObserver({ document: dom.document, MutationObserver: dom.MutationObserver });
  });

  // The Teams loading logo: .logo-wrapper > .logo-container > six .logo-layer.
  const teamsLogo = () => {
    const layers = ['layer-purple', 'layer-blue', 'layer-t-letter'].map((c) => dom.el('div', { class: `logo-layer ${c}` }));
    const container = dom.el('div', { class: 'logo-container' }, layers);
    dom.document.body.appendChild(dom.el('div', { class: 'logo-wrapper' }, [container]));
    return { container, layers };
  };
  const rabbit = () => dom.document.querySelector('svg.teamsty-splash');

  it('coelho entra no lugar da logo do Teams, sem remover as camadas dela', () => {
    const { container, layers } = teamsLogo();
    mountSplash({ document: dom.document, observer });
    const svg = rabbit();
    assert.ok(svg);
    assert.equal(svg.parentNode, container);
    assert.equal(svg.getAttribute('viewBox'), '0 0 32 32');
    assert.equal(svg.getAttribute('aria-hidden'), 'true');
    assert.ok(layers.every((l) => l.parentNode === container));
    assert.equal(container.hasAttribute('data-teamsty-splash'), true);
    assert.ok(dom.document.getElementById('teamsty-splash-style'));
  });

  it('coelho chega quando a logo do Teams aparece depois', async () => {
    mountSplash({ document: dom.document, observer });
    assert.equal(rabbit(), null);
    teamsLogo();
    await dom.flush();
    assert.ok(rabbit());
  });

  it('não duplica o coelho nem quebra sem a logo; off desfaz tudo', async () => {
    const off = mountSplash({ document: dom.document, observer });
    assert.equal(dom.document.getElementById('teamsty-splash-style'), null);
    const { container } = teamsLogo();
    const off2 = mountSplash({ document: dom.document, observer });
    await dom.flush();
    assert.equal(dom.document.querySelectorAll('svg.teamsty-splash').length, 1);
    off();
    off2();
    assert.equal(rabbit() === null, true);
    assert.equal(container.hasAttribute('data-teamsty-splash'), false);
    assert.equal(dom.document.getElementById('teamsty-splash-style') === null, true);
  });

  it('cada coelho usa os próprios recortes (Teams pode ter outra logo, oculta)', () => {
    const hidden = dom.el('div', { class: 'logo-container' });
    dom.document.body.appendChild(dom.el('div', { style: 'display:none' }, [hidden]));
    teamsLogo();
    mountSplash({ document: dom.document, observer });
    const svgs = dom.document.querySelectorAll('svg.teamsty-splash');
    assert.equal(svgs.length, 2);
    const idsOf = (svg) => svg.querySelectorAll('clipPath').map((c) => c.id);
    const [a, b] = svgs.map(idsOf);
    assert.equal(a.length, 6);
    assert.ok(a.every((id) => !b.includes(id)), `${a} / ${b}`);
    for (const svg of svgs) {
      const own = new Set(idsOf(svg));
      const refs = svg.querySelectorAll('[clip-path]').map((el) => /^url\(#(.+)\)$/.exec(el.getAttribute('clip-path'))[1]);
      assert.ok(refs.length >= 6);
      assert.ok(refs.every((id) => own.has(id)), refs.join());
    }
  });

  it('cópias que o Teams mostra depois seguem o relógio da primeira (ficam em sincronia)', () => {
    const hidden = dom.el('div', { class: 'logo-container' });
    dom.document.body.appendChild(dom.el('div', {}, [hidden]));
    teamsLogo();
    mountSplash({ document: dom.document, observer });
    const [later, first] = dom.document.querySelectorAll('svg.teamsty-splash');
    const fakeAnims = (startTime) => [{ startTime }, { startTime }];
    first.anims = fakeAnims(1000);
    first.getAnimations = (opts) => { assert.deepEqual(opts, { subtree: true }); return first.anims; };
    first.dispatch('animationstart');
    assert.deepEqual(first.anims.map((a) => a.startTime), [1000, 1000]);
    // Teams shows the other copy 2.8 s later: its animations start from zero.
    later.anims = fakeAnims(3800);
    later.getAnimations = () => later.anims;
    later.dispatch('animationstart');
    assert.deepEqual(later.anims.map((a) => a.startTime), [1000, 1000]);
  });

  it('sem Web Animations (ou antes de começar) não quebra', () => {
    teamsLogo();
    mountSplash({ document: dom.document, observer });
    const svg = rabbit();
    assert.doesNotThrow(() => svg.dispatch('animationstart'));
    svg.getAnimations = () => [{ startTime: null }];
    assert.doesNotThrow(() => svg.dispatch('animationstart'));
  });

  it('o rig tem as peças da animação aprovada', () => {
    teamsLogo();
    mountSplash({ document: dom.document, observer });
    const svg = rabbit();
    for (const cls of ['tsy-body', 'tsy-ear-l', 'tsy-ear-r', 'tsy-m-closed', 'tsy-m-open', 'tsy-carrot', 'tsy-tongue', 'tsy-eyes-open', 'tsy-eyes-happy', 'tsy-crumbs']) {
      assert.ok(svg.querySelector(`.${cls}`), cls);
    }
    // clip paths: ears, head, eaten piece, open mouth (carrot), lick (tongue)
    for (const id of ['ear-l', 'ear-r', 'head', 'eaten', 'mouth', 'lick']) {
      assert.ok(svg.querySelectorAll('clipPath').some((c) => c.id.startsWith(`teamsty-splash-${id}-`)), id);
    }
  });

  it('CSS: camadas do Teams ocultas, nomes com prefixo e respeita reduzir movimento', () => {
    assert.match(SPLASH_CSS, /\[data-teamsty-splash\] > \.logo-layer \{[^}]*visibility: hidden !important/);
    assert.match(SPLASH_CSS, /@media \(prefers-reduced-motion: reduce\)/);
    assert.match(SPLASH_CSS, /animation-duration: 4\.8s/);
    const names = [...SPLASH_CSS.matchAll(/@keyframes ([\w-]+)/g)].map((m) => m[1]);
    assert.ok(names.length >= 10);
    assert.ok(names.every((n) => n.startsWith('teamsty-splash-')), names.join());
    assert.doesNotMatch(SPLASH_CSS, /(^|[\s,}])\.(body|eye|carrot|tongue)\b/m);
  });
});

describe('teamsty splash: opção', () => {
  const memoryStore = (data = {}) => ({ get: (k, d) => (k in data ? data[k] : d), set: (k, v) => { data[k] = v; }, data });

  it('ligada por padrão; só false desliga', () => {
    assert.equal(readSplashSetting({ store: memoryStore() }), true);
    assert.equal(readSplashSetting({ store: memoryStore({ general: { splash: 'x' } }) }), true);
    assert.equal(readSplashSetting({ store: memoryStore({ general: { splash: false } }) }), false);
    assert.equal(readSplashSetting({ store: { get: () => { throw new Error('quebrado'); } } }), true);
  });

  it('gravar não apaga a opção de links msteams', () => {
    const store = memoryStore({ general: { msteams: true } });
    setSplashEnabled(false, { store });
    assert.deepEqual(store.data.general, { msteams: true, splash: false });
    setSplashEnabled(true, { store });
    assert.equal(readSplashSetting({ store }), true);
  });
});
