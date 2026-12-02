'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = (name) => fs.readFileSync(path.join(__dirname, '..', '..', '.github', 'workflows', name), 'utf8');

describe('teamsty workflows', () => {
  for (const name of ['teamsty-sync.yml', 'teamsty-release.yml']) {
    it(`${name} fixa o gh no repositório do fork (o remoto upstream não pode ganhar)`, () => {
      assert.match(read(name), /GH_REPO: \$\{\{ github\.repository \}\}/);
    });
  }

  it('sync usa um token próprio para push de workflows e para disparar o CI no PR', () => {
    const sync = read('teamsty-sync.yml');
    assert.match(sync, /token: \$\{\{ secrets\.TEAMSTY_SYNC_TOKEN \}\}/);
    assert.match(sync, /GH_TOKEN: \$\{\{ secrets\.TEAMSTY_SYNC_TOKEN \}\}/);
  });

  it('sync desliga workflows do upstream que não sejam teamsty-*', () => {
    const sync = read('teamsty-sync.yml');
    assert.match(sync, /gh workflow disable/);
    assert.match(sync, /teamsty-/);
  });
});
