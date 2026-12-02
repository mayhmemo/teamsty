'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const pkg = require('../../package.json');

describe('teamsty branding', () => {
  it('nome, versão e licença', () => {
    assert.equal(pkg.name, 'teamsty');
    assert.equal(pkg.productName, 'Teamsty');
    assert.match(pkg.version, /^\d+\.\d+\.\d+$/);
    assert.equal(pkg.license, 'GPL-3.0-or-later');
  });

  it('mantém o crédito ao autor original e inclui o mantenedor do fork', () => {
    assert.equal(pkg.author.name, 'Ismael Martinez');
    assert.ok(pkg.contributors.some((c) => (c.name ?? c).includes('mayhmemo')));
  });

  it('aponta repositório e publicação para o fork', () => {
    assert.match(pkg.repository.url, /mayhmemo\/teamsty/);
    assert.equal(pkg.build.linux.publish.owner, 'mayhmemo');
    assert.equal(pkg.build.linux.publish.repo, 'teamsty');
  });

  it('usa appId e nomes de instalação próprios', () => {
    assert.equal(pkg.build.appId, 'io.github.mayhmemo.teamsty');
    assert.equal(pkg.build.linux.executableName, 'teamsty');
    assert.equal(pkg.build.linux.desktop.entry.Name, 'Teamsty');
    assert.equal(pkg.desktopName, 'teamsty.desktop');
  });
});
