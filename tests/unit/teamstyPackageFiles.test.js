'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { build } = require('../../package.json');

// electron-builder: a platform `files` list made only of exclusions packs
// "**/*" (the whole repo) and ignores the top-level list. Every platform list
// must repeat the top-level patterns.
const PLATFORMS = ['linux', 'win', 'mac', 'snap', 'appImage', 'deb', 'rpm', 'nsis', 'dmg', 'flatpak'];

describe('teamsty build: arquivos do pacote', () => {
  it('a lista principal só inclui app e licença', () => {
    assert.deepEqual(build.files.filter((p) => !p.startsWith('!')), ['app/**/*', 'LICENSE.md']);
  });

  it('listas por plataforma repetem a lista principal', () => {
    for (const key of PLATFORMS) {
      const files = build[key]?.files;
      if (!files) continue;
      for (const pattern of build.files) assert.ok(files.includes(pattern), `${key}.files sem ${pattern}`);
    }
  });

  it('o Linux continua sem o cbor-extract compilado', () => {
    assert.ok(build.linux.files.includes('!**/node_modules/cbor-extract/build{,/**}'));
  });
});
