'use strict';

const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { createRemoteThemes } = require('../../app/teamsty/main/themes/remote');
const { cacheFileFor, MAX_THEME_BYTES } = require('../../app/teamsty/main/themes/sources');

function memoryStore(initial = {}) {
  const data = structuredClone(initial);
  return {
    data,
    get: (key, fallback) => (key in data ? structuredClone(data[key]) : fallback),
    set: (key, value) => { data[key] = structuredClone(value); },
  };
}

const css = (body, headers = { 'content-type': 'text/css' }) => new Response(body, { status: 200, headers });

describe('teamsty remote themes', () => {
  let cacheDir;
  let store;
  let responses;
  let remote;

  beforeEach(() => {
    cacheDir = fs.mkdtempSync(path.join(os.tmpdir(), 'teamsty-remote-'));
    store = memoryStore();
    responses = new Map();
    const fetch = async (url) => {
      const r = responses.get(url);
      if (r instanceof Error) throw r;
      if (!r) return new Response('nope', { status: 404 });
      return typeof r === 'function' ? r() : r;
    };
    remote = createRemoteThemes({ store, cacheDir, fetch });
  });

  const urls = () => store.get('themes', {}).urls ?? [];

  it('add grava o cache e registra a url', async () => {
    const url = 'https://example.com/noite.css';
    responses.set(url, () => css('body{color:red}'));
    const { id } = await remote.add(url);
    assert.match(id, /^url:[0-9a-f]{12}$/);
    assert.equal(fs.readFileSync(cacheFileFor(cacheDir, id), 'utf8'), 'body{color:red}');
    assert.deepEqual(urls(), [{ id, url }]);
  });

  it('add do mesmo link não duplica', async () => {
    const url = 'https://example.com/noite.css';
    responses.set(url, () => css('body{}'));
    await remote.add(url);
    await remote.add(url);
    assert.equal(urls().length, 1);
  });

  const rejects = (promise, code) => assert.rejects(promise, (err) => err.code === code);

  it('recusa http:', async () => {
    await rejects(remote.add('http://example.com/a.css'), 'invalid-url');
  });

  it('recusa 404', async () => {
    await rejects(remote.add('https://example.com/missing.css'), 'http-error');
  });

  it('recusa resposta HTML', async () => {
    responses.set('https://example.com/page', () => css('  <!doctype html><html>', { 'content-type': 'text/html' }));
    await rejects(remote.add('https://example.com/page'), 'not-css');
  });

  it('recusa corpo acima de 2 MB', async () => {
    responses.set('https://example.com/big.css', () => css('a'.repeat(MAX_THEME_BYTES + 1)));
    await rejects(remote.add('https://example.com/big.css'), 'too-large');
  });

  it('recusa redirecionamento para http:', async () => {
    responses.set('https://example.com/r.css', () => new Response(null, { status: 302, headers: { location: 'http://example.com/a.css' } }));
    await rejects(remote.add('https://example.com/r.css'), 'invalid-url');
  });

  it('segue redirecionamento https', async () => {
    responses.set('https://example.com/r.css', () => new Response(null, { status: 302, headers: { location: '/final.css' } }));
    responses.set('https://example.com/final.css', () => css('body{}'));
    const { id } = await remote.add('https://example.com/r.css');
    assert.ok(fs.existsSync(cacheFileFor(cacheDir, id)));
  });

  it('servidor que não responde expira como timeout', async () => {
    const hang = (url, { signal } = {}) => new Promise((_, reject) => {
      signal?.addEventListener('abort', () => reject(signal.reason));
    });
    const slow = createRemoteThemes({ store, cacheDir, fetch: hang, timeoutMs: 50 });
    await rejects(slow.add('https://example.com/lento.css'), 'timeout');
  });

  it('remove ignora id desconhecido e não apaga fora do cache', () => {
    const victim = path.join(path.dirname(cacheDir), `${path.basename(cacheDir)}-victim.css`);
    fs.writeFileSync(victim, 'x');
    const id = `url:x/../../${path.basename(cacheDir)}-victim`;
    try {
      remote.remove(id);
      assert.equal(fs.existsSync(victim), true);
    } finally {
      fs.rmSync(victim, { force: true });
    }
  });

  it('falha de rede vira network', async () => {
    responses.set('https://example.com/x.css', new TypeError('fetch failed'));
    await rejects(remote.add('https://example.com/x.css'), 'network');
  });

  it('refresh com erro mantém o cache anterior', async () => {
    const url = 'https://example.com/noite.css';
    responses.set(url, () => css('body{color:red}'));
    const { id } = await remote.add(url);
    responses.set(url, () => new Response('down', { status: 500 }));
    await rejects(remote.refresh(id), 'http-error');
    assert.equal(fs.readFileSync(cacheFileFor(cacheDir, id), 'utf8'), 'body{color:red}');
  });

  it('remove apaga cache, urls e enabled', async () => {
    const url = 'https://example.com/noite.css';
    responses.set(url, () => css('body{}'));
    const { id } = await remote.add(url);
    store.set('themes', { ...store.get('themes'), enabled: [id, 'file:a.css'] });
    remote.remove(id);
    assert.deepEqual(urls(), []);
    assert.deepEqual(store.get('themes').enabled, ['file:a.css']);
    assert.equal(fs.existsSync(cacheFileFor(cacheDir, id)), false);
  });
});
