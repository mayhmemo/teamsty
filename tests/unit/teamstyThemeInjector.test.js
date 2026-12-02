'use strict';

const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');

const { createInjector } = require('../../app/teamsty/main/themes/injector');

function fakeFrame(wc) {
  const frame = { scripts: [], fail: false, wc };
  frame.executeJavaScript = async (code) => {
    if (frame.fail) throw new Error('frame gone');
    frame.scripts.push(code);
  };
  return frame;
}

function fakeWebContents() {
  const wc = new EventEmitter();
  let next = 0;
  wc.active = new Map();
  wc.insertCSS = async (css) => { const key = `k${++next}`; wc.active.set(key, css); return key; };
  wc.removeInsertedCSS = async (key) => { wc.active.delete(key); };
  wc.mainFrame = fakeFrame(wc);
  wc.sub = fakeFrame(wc);
  wc.mainFrame.framesInSubtree = [wc.mainFrame, wc.sub];
  return wc;
}

describe('teamsty theme injector', () => {
  let wc;
  let injector;

  beforeEach(() => {
    wc = fakeWebContents();
    injector = createInjector({ fromFrame: (frame) => frame.wc });
  });

  it('aplica no frame principal com insertCSS', async () => {
    await injector.setCss('body{color:red}');
    await injector.attachFrame(wc.mainFrame, { isMainFrame: true });
    assert.deepEqual([...wc.active.values()], ['body{color:red}']);
  });

  it('reaplicar remove a chave anterior antes de inserir', async () => {
    await injector.attachFrame(wc.mainFrame, { isMainFrame: true });
    await injector.setCss('a{}');
    await injector.setCss('b{}');
    assert.deepEqual([...wc.active.values()], ['b{}']);
  });

  it('aplica em subframes com style#teamsty-themes', async () => {
    await injector.setCss('body{}');
    await injector.attachFrame(wc.sub, { isMainFrame: false });
    assert.equal(wc.sub.scripts.length, 1);
    assert.match(wc.sub.scripts[0], /teamsty-themes/);
    assert.match(wc.sub.scripts[0], /textContent/);
  });

  it('setCss reaplica em todos os subframes registrados', async () => {
    await injector.attachFrame(wc.sub, { isMainFrame: false });
    await injector.setCss('x{}');
    assert.match(wc.sub.scripts.at(-1), /x\{\}/);
  });

  it('CSS com crase, </style> e ${} vira string JSON no script', async () => {
    const css = 'a::after{content:"`</style>${alert(1)}"}';
    await injector.setCss(css);
    await injector.attachFrame(wc.sub, { isMainFrame: false });
    const script = wc.sub.scripts[0];
    assert.ok(script.includes(JSON.stringify(css)));
    assert.equal(script.includes(css), false);
  });

  it('CSS vazio remove o style dos subframes e o CSS do principal', async () => {
    await injector.attachFrame(wc.mainFrame, { isMainFrame: true });
    await injector.attachFrame(wc.sub, { isMainFrame: false });
    await injector.setCss('a{}');
    await injector.setCss('');
    assert.equal(wc.active.size, 0);
    assert.match(wc.sub.scripts.at(-1), /\.remove\(\)/);
  });

  it('did-finish-load reaplica sem duplicar', async () => {
    await injector.setCss('a{}');
    await injector.attachFrame(wc.mainFrame, { isMainFrame: true });
    wc.active.clear(); // the new page has no inserted CSS
    wc.emit('did-finish-load');
    await injector.idle();
    await injector.attachFrame(wc.mainFrame, { isMainFrame: true });
    assert.deepEqual([...wc.active.values()], ['a{}']);
  });

  it('did-finish-load logo após aplicar não deixa CSS duplicado', async () => {
    await injector.attachFrame(wc.mainFrame, { isMainFrame: true });
    await injector.setCss('a{}');
    wc.emit('did-finish-load');
    await injector.idle();
    await injector.setCss('');
    assert.deepEqual([...wc.active.values()], []);
  });

  it('falha síncrona no insertCSS não trava as próximas atualizações', async (t) => {
    t.mock.method(console, 'debug', () => {});
    await injector.attachFrame(wc.mainFrame, { isMainFrame: true });
    const insert = wc.insertCSS;
    wc.insertCSS = () => { throw new Error('Object has been destroyed'); };
    await assert.doesNotReject(injector.setCss('a{}'));
    wc.insertCSS = insert;
    await injector.setCss('b{}');
    assert.deepEqual([...wc.active.values()], ['b{}']);
  });

  it('setCss não lança quando o webContents some no meio', async () => {
    await injector.attachFrame(wc.mainFrame, { isMainFrame: true });
    Object.defineProperty(wc, 'mainFrame', { get() { throw new Error('destroyed'); } });
    assert.doesNotThrow(() => injector.setCss('a{}'));
  });

  it('webContents destruído sai do registro', async () => {
    await injector.attachFrame(wc.mainFrame, { isMainFrame: true });
    assert.equal(injector.size(), 1);
    wc.emit('destroyed');
    assert.equal(injector.size(), 0);
  });

  it('erro de executeJavaScript não propaga', async (t) => {
    t.mock.method(console, 'debug', () => {});
    wc.sub.fail = true;
    await injector.setCss('a{}');
    await assert.doesNotReject(injector.attachFrame(wc.sub, { isMainFrame: false }));
  });
});

describe('teamsty frame hook', () => {
  it('teamstyFrameFinishLoad repassa frames principais', (t) => {
    const frames = require('../../app/teamsty/main/frames');
    const seen = [];
    t.mock.method(frames, 'onFrameLoaded', (frame, options) => seen.push([frame, options]));
    const { teamstyFrameFinishLoad } = require('../../app/teamsty/main/hooks');
    const frame = { id: 'main' };
    teamstyFrameFinishLoad(true, 1, 2, { profileId: 'p1' }, { fromId: () => frame });
    assert.deepEqual(seen, [[frame, { profileId: 'p1', isMainFrame: true }]]);
  });
});
