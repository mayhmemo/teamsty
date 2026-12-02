'use strict';

const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createThemeService } = require('../../app/teamsty/main/themes');

function memoryStore(initial = {}) {
  const data = { ...initial };
  return { get: (k, d) => (k in data ? structuredClone(data[k]) : d), set: (k, v) => { data[k] = structuredClone(v); }, data };
}

const waitFor = async (check, ms = 1000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (check()) return true;
    await new Promise((r) => setTimeout(r, 20));
  }
  return check();
};

describe('teamsty theme service', () => {
  let tmp;
  let store;
  let injected;
  let service;
  const injector = { setCss: (css) => injected.push(css) };
  const last = () => injected.at(-1);
  const themesDir = () => path.join(tmp, 'themes');
  const writeTheme = (name, css) => fs.writeFileSync(path.join(themesDir(), name), css);
  const make = () => {
    service = createThemeService({ store, userData: tmp, configPath: tmp, fetch: async () => { throw new Error('offline'); }, injector });
    return service;
  };

  beforeEach(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'teamsty-svc-'));
    fs.mkdirSync(path.join(tmp, 'themes'));
    store = memoryStore();
    injected = [];
  });

  afterEach(() => {
    service?.close();
    service = null;
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  it('cria a pasta de temas e o quickcss.css vazios', () => {
    fs.rmSync(themesDir(), { recursive: true });
    const svc = make();
    assert.deepStrictEqual(svc.paths(), { themesDir: themesDir(), quickCssPath: path.join(tmp, 'quickcss.css') });
    assert.ok(fs.statSync(themesDir()).isDirectory());
    assert.strictEqual(fs.readFileSync(path.join(tmp, 'quickcss.css'), 'utf8'), '');
  });

  it('list mostra ligados primeiro, na ordem', () => {
    writeTheme('a.css', 'a{}');
    writeTheme('b.css', 'b{}');
    writeTheme('c.css', 'c{}');
    const svc = make();
    svc.setEnabled('file:c.css', true);
    svc.setEnabled('file:a.css', true);
    const files = svc.list().filter((t) => t.source === 'file').map((t) => [t.id, t.enabled]);
    assert.deepStrictEqual(files, [['file:c.css', true], ['file:a.css', true], ['file:b.css', false]]);
    assert.strictEqual(svc.list()[0].id, 'file:c.css');
  });

  it('compõe na ordem ligados + quickcss', () => {
    writeTheme('a.css', '.a{}');
    writeTheme('b.css', '.b{}');
    const svc = make();
    svc.setQuickCss('.quick{}');
    svc.setEnabled('file:b.css', true);
    svc.setEnabled('file:a.css', true);
    assert.strictEqual(last(), '\n/* teamsty: file:b.css */\n.b{}\n/* teamsty: file:a.css */\n.a{}\n/* teamsty: quickcss */\n.quick{}');
  });

  it('tema ligado apagado do disco some do CSS e da lista, mas continua em enabled', async () => {
    writeTheme('a.css', '.a{}');
    writeTheme('b.css', '.b{}');
    const svc = make();
    svc.setEnabled('file:a.css', true);
    svc.setEnabled('file:b.css', true);
    fs.rmSync(path.join(themesDir(), 'a.css'));
    assert.ok(await waitFor(() => !last().includes('.a{}')), 'CSS do tema apagado saiu');
    assert.ok(last().includes('.b{}'));
    assert.ok(!svc.list().some((t) => t.id === 'file:a.css'));
    assert.deepStrictEqual(store.data.themes.enabled, ['file:a.css', 'file:b.css']);
    writeTheme('a.css', '.a2{}');
    assert.ok(await waitFor(() => last().includes('.a2{}')), 'volta quando o arquivo volta');
  });

  it('editar um .css ligado reaplica em até 1 s', async () => {
    writeTheme('a.css', '.old{}');
    const svc = make();
    let changed = 0;
    svc.on('changed', () => changed++);
    svc.setEnabled('file:a.css', true);
    writeTheme('a.css', '.new{}');
    assert.ok(await waitFor(() => last().includes('.new{}'), 1000));
    assert.ok(changed >= 2);
  });

  it('move usa a posição visível mesmo com id fantasma em enabled', () => {
    writeTheme('a.css', '.a{}');
    writeTheme('b.css', '.b{}');
    store = memoryStore({ themes: { enabled: ['file:a.css', 'file:ghost.css', 'file:b.css'], urls: [] } });
    const svc = make();
    svc.move('file:a.css', 1);
    assert.deepStrictEqual(svc.list().filter((t) => t.enabled).map((t) => t.id), ['file:b.css', 'file:a.css']);
    svc.move('file:a.css', 0);
    assert.deepStrictEqual(svc.list().filter((t) => t.enabled).map((t) => t.id), ['file:a.css', 'file:b.css']);
    assert.ok(store.data.themes.enabled.includes('file:ghost.css'));
  });

  it('@import de qualquer tema ou do QuickCSS vai para o topo', () => {
    writeTheme('a.css', '.a{}');
    writeTheme('b.css', '@import url("https://fonts.example/b.css");\n.b{}');
    const svc = make();
    svc.setEnabled('file:a.css', true);
    svc.setEnabled('file:b.css', true);
    svc.setQuickCss("@import 'https://q.example/q.css';\n.q{}");
    const css = last();
    assert.ok(css.startsWith('@import url("https://fonts.example/b.css");\n@import \'https://q.example/q.css\';\n'), css);
    assert.strictEqual(css.match(/@import/g).length, 2);
    assert.ok(css.indexOf('.a{}') < css.indexOf('.b{}'));
  });

  it('injector que falha não derruba o serviço', (t) => {
    t.mock.method(console, 'warn', () => {});
    writeTheme('a.css', '.a{}');
    injector.setCss = () => { throw new Error('boom'); };
    try {
      const svc = make();
      assert.doesNotThrow(() => svc.setEnabled('file:a.css', true));
    } finally {
      injector.setCss = (css) => injected.push(css);
    }
  });

  it('setQuickCss reaplica', () => {
    const svc = make();
    svc.setQuickCss('body{color:red}');
    assert.strictEqual(svc.getQuickCss(), 'body{color:red}');
    assert.ok(last().endsWith('/* teamsty: quickcss */\nbody{color:red}'));
  });

  it('editar o quickcss.css por fora reaplica', async () => {
    const svc = make();
    fs.writeFileSync(svc.paths().quickCssPath, '.outside{}');
    assert.ok(await waitFor(() => last()?.includes('.outside{}')));
  });

  it('importFile copia e não sobrescreve', () => {
    const src = path.join(tmp, 'src');
    fs.mkdirSync(src);
    fs.writeFileSync(path.join(src, 'meu.css'), '.one{}');
    writeTheme('meu.css', '.existing{}');
    writeTheme('meu-1.css', '.existing1{}');
    const svc = make();
    const { id } = svc.importFile(path.join(src, 'meu.css'));
    assert.strictEqual(id, 'file:meu-2.css');
    assert.strictEqual(fs.readFileSync(path.join(themesDir(), 'meu.css'), 'utf8'), '.existing{}');
    assert.strictEqual(fs.readFileSync(path.join(themesDir(), 'meu-2.css'), 'utf8'), '.one{}');
  });

  it('importFile recusa o que não é .css ou passa de 2 MB', () => {
    const svc = make();
    const big = path.join(tmp, 'big.css');
    fs.writeFileSync(big, 'a'.repeat(2 * 1024 * 1024 + 1));
    fs.writeFileSync(path.join(tmp, 'x.txt'), 'a');
    assert.throws(() => svc.importFile(big), { code: 'too-large' });
    assert.throws(() => svc.importFile(path.join(tmp, 'x.txt')), { code: 'not-css' });
    assert.deepStrictEqual(fs.readdirSync(themesDir()), []);
  });

  it('recusa QuickCSS acima de 2 MB', () => {
    const svc = make();
    svc.setQuickCss('.keep{}');
    assert.throws(() => svc.setQuickCss('a'.repeat(2 * 1024 * 1024 + 1)), { code: 'too-large' });
    assert.strictEqual(svc.getQuickCss(), '.keep{}');
  });

  it('link sem cache aparece como missing e fica fora do CSS', () => {
    store = memoryStore({ themes: { enabled: ['url:abc'], urls: [{ id: 'url:abc', url: 'https://e.com/t.css' }] } });
    const svc = make();
    const theme = svc.list().find((t) => t.id === 'url:abc');
    assert.equal(theme.missing, true);
    assert.ok(!last().includes('url:abc'));
  });

  it('removeUrl tira o tema de enabled e reaplica', () => {
    store = memoryStore({ themes: { enabled: ['url:abc'], urls: [{ id: 'url:abc', url: 'https://e.com/t.css' }] } });
    fs.mkdirSync(path.join(tmp, 'teamsty-theme-cache'));
    fs.writeFileSync(path.join(tmp, 'teamsty-theme-cache', 'url-abc.css'), '.remote{}');
    const svc = make();
    assert.ok(svc.list()[0].enabled);
    svc.removeUrl('url:abc');
    assert.ok(!last().includes('.remote{}'));
    assert.deepStrictEqual(store.data.themes, { enabled: [], urls: [] });
  });

  it('close para de observar os arquivos', async () => {
    writeTheme('a.css', '.a{}');
    const svc = make();
    svc.setEnabled('file:a.css', true);
    svc.close();
    const count = injected.length;
    writeTheme('a.css', '.changed{}');
    await new Promise((r) => setTimeout(r, 400));
    assert.strictEqual(injected.length, count);
  });
});
