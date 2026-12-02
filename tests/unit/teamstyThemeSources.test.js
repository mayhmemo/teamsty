'use strict';

const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { parseCssMeta, listThemes, MAX_THEME_BYTES } = require('../../app/teamsty/main/themes/sources');

describe('teamsty theme sources', () => {
  let root;
  let themesDir;
  let cacheDir;
  const list = (urls = []) => listThemes({ configPath: root, themesDir, cacheDir, urls });
  const byId = (themes, id) => themes.find((t) => t.id === id);

  beforeEach((t) => {
    root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'teamsty-sources-')));
    themesDir = path.join(root, 'themes');
    cacheDir = path.join(root, 'teamsty-theme-cache');
    fs.mkdirSync(themesDir);
    fs.mkdirSync(cacheDir);
    t.mock.method(console, 'warn', () => {});
  });

  it('parseCssMeta lê @name, @author e @description do primeiro comentário', () => {
    const css = '/**\n * @name Roxo\n * @author Ana\n * @description Tudo roxo\n * @version 1.2\n */\nbody{}';
    assert.deepEqual(parseCssMeta(css), { name: 'Roxo', author: 'Ana', description: 'Tudo roxo', version: '1.2' });
  });

  it('parseCssMeta ignora metadados fora do primeiro comentário', () => {
    assert.deepEqual(parseCssMeta('body{}\n/** @name Tarde */'), {});
  });

  it('lista os temas embutidos do upstream como builtin:<id>', () => {
    const theme = byId(list(), 'builtin:compactDark');
    assert.equal(theme.source, 'builtin');
    assert.equal(theme.name, 'Compact Dark');
    assert.ok(fs.existsSync(theme.cssPath));
  });

  it('lista pastas do upstream como folder:<id>', () => {
    fs.mkdirSync(path.join(themesDir, 'glass'));
    fs.writeFileSync(path.join(themesDir, 'glass', 'theme.json'), JSON.stringify({ id: 'glass', name: 'Glass', css: 't.css' }));
    fs.writeFileSync(path.join(themesDir, 'glass', 't.css'), 'body{}');
    const theme = byId(list(), 'folder:glass');
    assert.equal(theme.source, 'folder');
    assert.equal(theme.name, 'Glass');
  });

  it('lista .css soltos como file:<arquivo> com nome do @name', () => {
    fs.writeFileSync(path.join(themesDir, 'roxo.css'), '/** @name Roxo Total @author Ana */ body{}');
    const theme = byId(list(), 'file:roxo.css');
    assert.equal(theme.source, 'file');
    assert.equal(theme.name, 'Roxo Total');
    assert.equal(theme.author, 'Ana');
    assert.equal(theme.cssPath, path.join(themesDir, 'roxo.css'));
  });

  it('usa o nome do arquivo quando não há @name', () => {
    fs.writeFileSync(path.join(themesDir, 'simples.css'), 'body{}');
    assert.equal(byId(list(), 'file:simples.css').name, 'simples');
  });

  it('ignora .css acima de 2 MB', () => {
    fs.writeFileSync(path.join(themesDir, 'grande.css'), Buffer.alloc(MAX_THEME_BYTES + 1, 0x20));
    assert.equal(byId(list(), 'file:grande.css'), undefined);
  });

  it('ignora symlink que aponta para fora da pasta de temas', () => {
    const outside = path.join(root, 'fora.css');
    fs.writeFileSync(outside, 'body{}');
    fs.symlinkSync(outside, path.join(themesDir, 'link.css'));
    assert.equal(byId(list(), 'file:link.css'), undefined);
  });

  it('lista temas por link; sem cache aparecem como missing', () => {
    const urls = [
      { id: 'url:aaaaaaaaaaaa', url: 'https://example.com/themes/noite.css' },
      { id: 'url:bbbbbbbbbbbb', url: 'https://example.com/sem-cache.css' },
    ];
    fs.writeFileSync(path.join(cacheDir, 'url-aaaaaaaaaaaa.css'), 'body{}');
    const themes = list(urls);
    const theme = byId(themes, 'url:aaaaaaaaaaaa');
    assert.equal(theme.source, 'url');
    assert.equal(theme.name, 'noite');
    assert.equal(theme.url, 'https://example.com/themes/noite.css');
    assert.equal(theme.missing, undefined);
    const missing = byId(themes, 'url:bbbbbbbbbbbb');
    assert.equal(missing.missing, true);
    assert.equal(missing.name, 'sem-cache');
  });

  it('link com % malformado aparece com o host', () => {
    fs.writeFileSync(path.join(cacheDir, 'url-cccccccccccc.css'), 'body{}');
    const theme = byId(list([{ id: 'url:cccccccccccc', url: 'https://cdn.example.com/%E0%A4%A.css' }]), 'url:cccccccccccc');
    assert.equal(theme.name, 'cdn.example.com');
  });
});
