'use strict';

const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync, spawnSync } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const SCRIPT = path.join(__dirname, '..', '..', 'scripts', 'sync-decor-lib.mjs');
const DECOR = path.join(__dirname, '..', '..', 'app', 'teamsty', 'plugins', 'decor');

const run = (...args) => spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8' });
const sha = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');

function write(root, rel, text) {
  fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
  fs.writeFileSync(path.join(root, rel), text);
}

describe('teamsty sync-decor-lib', () => {
  let tmp;
  let from;
  let to;
  const git = (...args) => execFileSync('git', ['-C', from, '-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { encoding: 'utf8' }).trim();

  beforeEach(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'teamsty-sync-'));
    from = path.join(tmp, 'teams-decor');
    to = path.join(tmp, 'decor');
    write(from, 'extension/manifest.json', JSON.stringify({ version: '9.9.9' }));
    write(from, 'extension/lib/a.js', 'a');
    write(from, 'extension/decorations/x.svg', '<svg/>');
    for (const f of ['popup.html', 'popup.js', 'options.html', 'options.js', 'content.css', 'host.js', 'background.js']) write(from, `extension/${f}`, f);
    execFileSync('git', ['init', '-q', from]);
    git('add', '.');
    git('commit', '-qm', 'inicial');
  });
  afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

  it('copia o núcleo e as telas e grava o commit', () => {
    const res = run('--from', from, '--to', to);
    assert.equal(res.status, 0, res.stderr);
    const source = JSON.parse(fs.readFileSync(path.join(to, 'SOURCE.json'), 'utf8'));
    assert.equal(source.commit, git('rev-parse', 'HEAD'));
    assert.equal(source.version, '9.9.9');
    assert.deepEqual(Object.keys(source.files).sort(), [
      'decorations/x.svg', 'lib/a.js', 'options.html', 'options.js', 'popup.html', 'popup.js', 'style.css',
    ]);
    for (const [rel, hash] of Object.entries(source.files)) assert.equal(sha(path.join(to, rel)), hash, rel);
    assert.equal(fs.readFileSync(path.join(to, 'style.css'), 'utf8'), 'content.css');
    assert.equal(fs.existsSync(path.join(to, 'host.js')), false);
    assert.equal(fs.existsSync(path.join(to, 'background.js')), false);
  });

  it('recusa origem com mudança não commitada', () => {
    write(from, 'extension/lib/a.js', 'mudou');
    const res = run('--from', from, '--to', to);
    assert.notEqual(res.status, 0);
    assert.equal(fs.existsSync(to), false);
  });

  it('não apaga os adaptadores do Teamsty e tira o que sumiu da origem', () => {
    run('--from', from, '--to', to);
    write(to, 'native.js', 'adaptador');
    fs.rmSync(path.join(from, 'extension/decorations/x.svg'));
    git('commit', '-qam', 'remove x');
    assert.equal(run('--from', from, '--to', to).status, 0);
    assert.equal(fs.readFileSync(path.join(to, 'native.js'), 'utf8'), 'adaptador');
    assert.equal(fs.existsSync(path.join(to, 'decorations/x.svg')), false);
  });

  it('--check acusa arquivo editado à mão', () => {
    run('--from', from, '--to', to);
    assert.equal(run('--check', '--to', to).status, 0);
    write(to, 'lib/a.js', 'editado');
    const res = run('--check', '--to', to);
    assert.equal(res.status, 1);
    assert.match(res.stdout + res.stderr, /lib\/a\.js/);
  });

  it('a cópia no repositório confere com o SOURCE.json', () => {
    const res = run('--check', '--to', DECOR);
    assert.equal(res.status, 0, res.stdout + res.stderr);
  });
});
