'use strict';

const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createJsonStorage, createSecrets } = require('../../app/teamsty/main/plugins/storage');

const DECOR = path.join(__dirname, '..', '..', 'app', 'teamsty', 'plugins', 'decor');
const native = require(path.join(DECOR, 'native.js'));
const { createImageStore } = require(path.join(DECOR, 'native', 'imageStore.js'));
const { exportBackup } = require(path.join(DECOR, 'lib', 'backup.js'));
const { generateKeyPair } = require(path.join(DECOR, 'lib', 'signing.js'));
const { fingerprint } = require(path.join(DECOR, 'lib', 'service.js'));

const GUID = '0f8fad5b-d9cb-469f-a165-70867728950e';
const SERVER = 'https://decor.exemplo.dev';

// "Cifra" reversível só para o teste: o Teamsty usa o safeStorage do Electron.
const safeStorage = {
  isEncryptionAvailable: () => true,
  encryptString: (s) => Buffer.from(`x${s}`),
  decryptString: (b) => b.toString().slice(1),
};

const json = (status, body) => ({ ok: status < 400, status, headers: new Headers(), json: async () => body });

describe('teamsty decor native', () => {
  let tmp;
  let emitted;
  let requests;
  let methods;

  let clock;
  function start() {
    methods = null;
    const ctx = {
      expose: (m) => { methods = m; },
      emit: (name) => emitted.push(name),
      storage: createJsonStorage(path.join(tmp, 'storage.json')),
      fetch: async (url, init = {}) => {
        requests.push([init.method ?? 'GET', url]);
        if (url === `${SERVER}/health`) return json(200, { service: 'teams-decor' });
        if (url.startsWith(`${SERVER}/decorations?p=`)) return json(200, { decorations: {} });
        if (url === `${SERVER}/decoration`) return json(200, {});
        return json(404, { error: 'não achei' });
      },
      cacheDir: path.join(tmp, 'cache'),
      log: { info() {}, warn() {}, error() {} },
    };
    native.start(ctx, { now: () => clock });
  }

  const call = (method, msg, { profile = 'default', source = 'panel' } = {}) => {
    const dir = path.join(tmp, 'profiles', profile);
    return methods[method]({
      caller: { profileId: profile, source },
      profileStorage: createJsonStorage(path.join(dir, 'storage.json')),
      profileSecrets: createSecrets(path.join(dir, 'secrets.json'), safeStorage),
    }, msg);
  };
  const rejectsUser = (promise, text) => assert.rejects(promise, (err) => err.code === 'user' && (!text || err.message === text));

  beforeEach(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'teamsty-decor-'));
    emitted = [];
    requests = [];
    clock = 1_000_000;
    start();
  });
  afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

  it('chave por perfil, gerada uma vez, sobrevive a reiniciar', async () => {
    assert.deepEqual(await call('keyInfo', {}), { exists: false });
    await call('exportKey', { passphrase: 'senha longa o bastante' });
    const first = await call('keyInfo', {});
    assert.equal(first.exists, true);
    assert.equal(first.exportable, true);
    start();
    assert.deepEqual(await call('keyInfo', {}), first);
    assert.deepEqual(await call('keyInfo', {}, { profile: 'p2' }), { exists: false });
    const saved = fs.readFileSync(path.join(tmp, 'profiles', 'default', 'secrets.json'), 'utf8');
    assert.doesNotMatch(saved, /"d"/, 'a chave privada não fica em texto puro');
  });

  it('backup gerado pelo lib importa e mantém a impressão digital', async () => {
    const pair = await generateKeyPair(true);
    const backup = await exportBackup(pair, 'senha longa o bastante');
    const res = await call('importKey', { backup, passphrase: 'senha longa o bastante' });
    assert.equal(res.fingerprint, await fingerprint(pair.publicKey));
    assert.equal((await call('keyInfo', {})).fingerprint, res.fingerprint);
    assert.deepEqual(emitted, ['changed']);
    await rejectsUser(call('importKey', { backup: 'x'.repeat(10_001), passphrase: 'a' }), 'Arquivo inválido: não é um backup do Teams Decor.');
  });

  it('perfil sem Teams aberto não escolhe', async () => {
    await call('setServer', { apiBase: SERVER });
    const text = 'Abra o Teams neste perfil para escolher sua decoração.';
    await rejectsUser(call('getMine', { guid: GUID }), text);
    await rejectsUser(call('setDecoration', { guid: GUID, decorationId: 'aro-roxo' }), text);
    assert.deepEqual(await call('whoami', {}), { guid: null });

    await call('me', GUID, { source: 'page' });
    assert.deepEqual(await call('whoami', {}), { guid: GUID });
    assert.deepEqual(await call('whoami', {}, { profile: 'p2' }), { guid: null });
    assert.deepEqual(await call('getMine', {}), { decorationId: null });
    await call('setDecoration', { decorationId: 'aro-roxo' });
    assert.ok(requests.some(([m, u]) => m === 'PUT' && u === `${SERVER}/decoration`));
  });

  it('GUID do painel é ignorado: vale o que a página do perfil informou', async () => {
    await call('setServer', { apiBase: SERVER });
    await call('me', GUID, { source: 'page' });
    const other = '11111111-2222-4333-8444-555555555555';
    await call('userCode', { guid: other });
    const mine = await call('userCode', {});
    assert.equal(mine.live, true);
    const { hashUserId } = require(path.join(DECOR, 'lib', 'ids.js'));
    assert.equal(mine.code, await hashUserId(GUID));
  });

  it('GUID sem notícia da página expira (saiu da conta ou fechou o Teams)', async () => {
    await call('setServer', { apiBase: SERVER });
    await call('me', GUID, { source: 'page' });
    clock += 9 * 60_000;
    assert.deepEqual(await call('whoami', {}), { guid: GUID });
    clock += 2 * 60_000;
    assert.deepEqual(await call('whoami', {}), { guid: null });
    await rejectsUser(call('setDecoration', { decorationId: 'aro-roxo' }), 'Abra o Teams neste perfil para escolher sua decoração.');
    await call('me', GUID, { source: 'page' });
    assert.deepEqual(await call('whoami', {}), { guid: GUID });
  });

  it('me ignora GUID inválido', async () => {
    assert.equal(await call('me', 'não é guid', { source: 'page' }), false);
    assert.deepEqual(await call('whoami', {}), { guid: null });
  });

  it('método do painel vindo da página é recusado', async () => {
    for (const method of ['keyInfo', 'exportKey', 'setServer', 'setDecoration', 'whoami', 'builtinCatalog']) {
      await rejectsUser(call(method, {}, { source: 'page' }), 'Disponível só no painel.');
    }
  });

  it('me vindo do painel é recusado', async () => {
    await rejectsUser(call('me', GUID), 'Disponível só no Teams.');
  });

  it('página e painel podem consultar', async () => {
    await call('setServer', { apiBase: SERVER });
    assert.deepEqual(await call('lookup', { prefixes: ['abcd'] }, { source: 'page' }), { decorations: {} });
    assert.deepEqual(await call('lookup', { prefixes: ['abce'] }), { decorations: {} });
  });

  it('setServer emite changed e fica salvo', async () => {
    assert.deepEqual(await call('setServer', { apiBase: SERVER }), { apiBase: SERVER });
    assert.deepEqual(emitted, ['changed']);
    start();
    assert.equal((await call('getServer', {})).apiBase, SERVER);
  });

  it('erro do service chega como code user', async () => {
    await rejectsUser(call('lookup', { prefixes: ['abcd'] }, { source: 'page' }));
    await rejectsUser(call('setServer', { apiBase: 'https://nao-e-decor.exemplo.dev' }));
  });

  it('catálogo embutido vem com data: URL', async () => {
    const list = await call('builtinCatalog', {});
    const catalog = JSON.parse(fs.readFileSync(path.join(DECOR, 'decorations', 'catalog.json'), 'utf8'));
    assert.deepEqual(list.map((d) => d.id), catalog.map((d) => d.id));
    assert.match(list.find((d) => d.id === 'aro-roxo').src, /^data:image\/svg\+xml;base64,/);
    assert.match(list.find((d) => d.id === 'pulso-roxo').src, /^data:image\/webp;base64,/);
  });
});

describe('teamsty decor image store', () => {
  let tmp;
  let clock;
  beforeEach(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'teamsty-decor-img-'));
    clock = 0;
  });
  afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

  it('cache de imagens respeita limites', async () => {
    const store = createImageStore(tmp, { limits: { maxBytes: 1000, maxEntries: 2 }, now: () => ++clock });
    await store.put('a', 'data:a');
    await store.put('b', 'data:b');
    assert.equal(await store.get('a'), 'data:a'); // a fica mais nova que b
    await store.put('c', 'data:c');
    assert.equal(await store.get('b'), null);
    assert.equal(await store.get('a'), 'data:a');
    assert.equal(await store.get('c'), 'data:c');
    assert.equal(fs.readdirSync(path.join(tmp, 'images')).length, 2);
  });

  it('limite de bytes mantém a recém-gravada', async () => {
    const store = createImageStore(tmp, { limits: { maxBytes: 10, maxEntries: 50 }, now: () => ++clock });
    await store.put('a', 'data:aaaa');
    await store.put('b', 'data:bbbbbbbb');
    assert.equal(await store.get('a'), null);
    assert.equal(await store.get('b'), 'data:bbbbbbbb');
  });

  it('índice corrompido conta como vazio', async () => {
    fs.mkdirSync(tmp, { recursive: true });
    fs.writeFileSync(path.join(tmp, 'images.json'), '{quebrado');
    const store = createImageStore(tmp, { now: () => ++clock });
    assert.equal(await store.get('a'), null);
    await store.put('a', 'data:a');
    assert.equal(await store.get('a'), 'data:a');
  });
});

describe('teamsty decor manifest', () => {
  it('versão do plugin acompanha a cópia do teams-decor', () => {
    const manifest = JSON.parse(fs.readFileSync(path.join(DECOR, 'plugin.json'), 'utf8'));
    const source = JSON.parse(fs.readFileSync(path.join(DECOR, 'SOURCE.json'), 'utf8'));
    assert.equal(manifest.version, source.version);
  });
});
