'use strict';

const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createJsonStorage, createSecrets, profileKey, pluginPaths } = require('../../app/teamsty/main/plugins/storage');

const fakeSafeStorage = (available = true) => ({
  isEncryptionAvailable: () => available,
  encryptString: (text) => Buffer.from([...text].reverse().join(''), 'utf8'),
  decryptString: (buf) => [...buf.toString('utf8')].reverse().join(''),
});

describe('teamsty plugin storage', () => {
  let dir;
  beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'teamsty-storage-')); });
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

  it('set/get sobrevive a nova instância', () => {
    const file = path.join(dir, 'a', 'storage.json');
    const s = createJsonStorage(file);
    assert.equal(s.get('x', 7), 7);
    s.set('x', { n: 1 });
    s.set('y', 'z');
    s.delete('y');
    const again = createJsonStorage(file);
    assert.deepEqual(again.get('x'), { n: 1 });
    assert.deepEqual(again.keys(), ['x']);
    assert.equal(fs.existsSync(`${file}.tmp`), false);
  });

  it('arquivo corrompido vira vazio', (t) => {
    t.mock.method(console, 'warn', () => {});
    const file = path.join(dir, 'storage.json');
    fs.writeFileSync(file, '{oops');
    const s = createJsonStorage(file);
    assert.deepEqual(s.keys(), []);
    s.set('a', 1);
    assert.equal(createJsonStorage(file).get('a'), 1);
  });

  it('get devolve cópia, não a referência guardada', () => {
    const s = createJsonStorage(path.join(dir, 's.json'));
    s.set('o', { a: 1 });
    s.get('o').a = 2;
    assert.deepEqual(s.get('o'), { a: 1 });
  });

  it('segredo fica cifrado no disco e volta em claro', () => {
    const file = path.join(dir, 'secrets.json');
    const secrets = createSecrets(file, fakeSafeStorage());
    secrets.set('key', 'segredo-123');
    assert.ok(!fs.readFileSync(file, 'utf8').includes('segredo-123'));
    assert.equal(createSecrets(file, fakeSafeStorage()).get('key'), 'segredo-123');
    secrets.delete('key');
    assert.equal(createSecrets(file, fakeSafeStorage()).get('key'), undefined);
  });

  it('sem criptografia lança secrets-unavailable e não grava', () => {
    const file = path.join(dir, 'secrets.json');
    const secrets = createSecrets(file, fakeSafeStorage(false));
    assert.throws(() => secrets.set('k', 'v'), { code: 'secrets-unavailable' });
    assert.throws(() => secrets.get('k'), { code: 'secrets-unavailable' });
    assert.equal(fs.existsSync(file), false);
  });

  it('profileKey: null vira default, id seguro fica, id estranho vira hash', () => {
    assert.equal(profileKey(null), 'default');
    assert.equal(profileKey(undefined), 'default');
    assert.equal(profileKey('perfil_2-a'), 'perfil_2-a');
    const odd = profileKey('../x y');
    assert.match(odd, /^p-[0-9a-f]{12}$/);
    assert.equal(profileKey('../x y'), odd);
    assert.match(profileKey('a'.repeat(65)), /^p-[0-9a-f]{12}$/);
  });

  it('perfis diferentes caem em arquivos diferentes', () => {
    const p = pluginPaths(dir, 'ola');
    assert.equal(p.storage, path.join(dir, 'ola', 'storage.json'));
    assert.equal(p.secrets, path.join(dir, 'ola', 'secrets.json'));
    assert.equal(p.cacheDir, path.join(dir, 'ola', 'cache'));
    assert.notEqual(p.profile('a').storage, p.profile('b').storage);
    assert.equal(p.profile(null).storage, path.join(dir, 'ola', 'profiles', 'default', 'storage.json'));
    assert.equal(p.profile('../x').secrets.startsWith(path.join(dir, 'ola', 'profiles') + path.sep), true);
  });
});
