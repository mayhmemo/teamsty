'use strict';

const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createSafeMode } = require('../../app/teamsty/main/safeMode');
const { createThemeService } = require('../../app/teamsty/main/themes');

describe('teamsty safe mode', () => {
  let dir;
  let file;
  let timers;
  const make = (argv = ['teamsty']) => createSafeMode({ argv, file, setTimer: (fn, ms) => { timers.push([fn, ms]); return { unref() {} }; } });
  const read = () => JSON.parse(fs.readFileSync(file, 'utf8'));

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'teamsty-safe-'));
    file = path.join(dir, 'teamsty-startup.json');
    timers = [];
  });
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

  it('flag ativa o modo seguro', () => {
    const s = make(['teamsty', '--teamsty-safe-mode']);
    assert.equal(s.active, true);
    assert.equal(s.reason, 'flag');
  });

  it('dois inícios pendentes seguidos ativam', () => {
    assert.equal(make().active, false);
    assert.deepEqual(read(), { pending: true, failures: 0 });
    assert.equal(make().active, false);
    const third = make();
    assert.equal(third.active, true);
    assert.equal(third.reason, 'crashes');
  });

  it('um início pendente não ativa', () => {
    make();
    const second = make();
    assert.equal(second.active, false);
    assert.deepEqual(read(), { pending: true, failures: 1 });
  });

  it('markHealthy zera e é agendado em 20 s', () => {
    make();
    const s = make();
    assert.equal(timers.at(-1)[1], 20000);
    timers.at(-1)[0]();
    assert.deepEqual(read(), { pending: false, failures: 0 });
    s.markHealthy();
    assert.equal(make().active, false);
  });

  it('página que cai antes de 20 s não conta como saída saudável', () => {
    const safe = make();
    safe.markCrashed();
    safe.markHealthy();
    assert.deepEqual(read(), { pending: true, failures: 0 });
    assert.equal(make().active, false);
    make().markCrashed();
    assert.equal(make().reason, 'crashes');
  });

  it('queda depois de 20 s não muda nada', () => {
    const safe = make();
    timers[0][0]();
    safe.markCrashed();
    assert.deepEqual(read(), { pending: false, failures: 0 });
  });

  it('exitArgs tira a flag', () => {
    const s = make(['/opt/teamsty', '--x', '--teamsty-safe-mode']);
    assert.deepEqual(s.exitArgs(), ['--x']);
  });

  it('arquivo corrompido conta como zero', () => {
    fs.writeFileSync(file, '{oops');
    const s = make();
    assert.equal(s.active, false);
    assert.deepEqual(read(), { pending: true, failures: 0 });
  });
});

describe('teamsty theme service disabled', () => {
  it('serviço de temas desligado aplica vazio', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'teamsty-svc-off-'));
    try {
      fs.mkdirSync(path.join(dir, 'themes'));
      fs.writeFileSync(path.join(dir, 'themes', 'a.css'), '.a{}');
      const data = { themes: { enabled: ['file:a.css'], urls: [] } };
      const store = { get: (k, d) => data[k] ?? d, set: (k, v) => { data[k] = v; } };
      const injected = [];
      let watched = 0;
      const svc = createThemeService({ store, userData: dir, configPath: dir, fetch: async () => null, injector: { setCss: (c) => injected.push(c) }, watch: () => { watched++; return { close() {}, on() {} }; }, disabled: true });
      fs.writeFileSync(path.join(dir, 'quickcss.css'), '.q{}');
      svc.setEnabled('file:a.css', true);
      svc.setQuickCss('.q2{}');
      assert.ok(injected.length > 0);
      assert.ok(injected.every((c) => c === ''));
      assert.equal(watched, 0);
      assert.equal(svc.list().find((t) => t.id === 'file:a.css').enabled, true);
      svc.close();
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
