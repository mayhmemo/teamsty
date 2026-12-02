'use strict';

const { describe, it, before } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

let upstreamVersion;
before(async () => {
  ({ upstreamVersion } = await import('../../scripts/teamsty-upstream-version.mjs'));
});

function git(cwd, ...args) {
  return execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...args], { cwd, encoding: 'utf8' });
}

describe('teamsty upstream version', () => {
  it('lê a versão do upstream no merge-base', () => {
    const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'teamsty-upver-'));
    git(cwd, 'init', '-q', '-b', 'up');
    fs.writeFileSync(path.join(cwd, 'package.json'), JSON.stringify({ version: '2.33.1' }));
    git(cwd, 'add', '.');
    git(cwd, 'commit', '-q', '-m', 'upstream');
    git(cwd, 'checkout', '-q', '-b', 'main');
    fs.writeFileSync(path.join(cwd, 'package.json'), JSON.stringify({ version: '0.1.0' }));
    git(cwd, 'commit', '-q', '-am', 'fork');
    git(cwd, 'checkout', '-q', 'up');
    fs.writeFileSync(path.join(cwd, 'package.json'), JSON.stringify({ version: '2.34.0' }));
    git(cwd, 'commit', '-q', '-am', 'upstream moves on');
    git(cwd, 'checkout', '-q', 'main');

    assert.equal(upstreamVersion({ cwd, ref: 'up' }), '2.33.1');
  });
});
