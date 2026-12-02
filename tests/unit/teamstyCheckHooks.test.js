'use strict';

const { describe, it, before } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const START = 'TEAMSTY-HOOK';
const END = 'TEAMSTY-HOOK-END';

let checkHooks;
before(async () => {
  ({ checkHooks } = await import('../../scripts/teamsty-check-hooks.mjs'));
});

function project(files, config) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'teamsty-hooks-'));
  const full = {
    hooks: [],
    literals: { pattern: 'teams-for-linux|teams_for_linux|Teams for Linux', scan: 'app', allow: [] },
    ...config,
  };
  fs.mkdirSync(path.join(root, 'scripts'), { recursive: true });
  fs.mkdirSync(path.join(root, 'app'), { recursive: true });
  fs.writeFileSync(path.join(root, 'scripts', 'teamsty-hooks.json'), JSON.stringify(full));
  for (const [name, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
    fs.writeFileSync(path.join(root, name), content);
  }
  return root;
}

describe('teamsty-check-hooks', () => {
  it('aceita gancho bem formado', () => {
    const root = project(
      { 'a.js': `x();\n// ${START}: x\ny();\n// ${END}\n` },
      { hooks: [{ name: 'x', file: 'a.js' }] },
    );
    assert.deepEqual(checkHooks(root).errors, []);
  });

  it('acusa gancho ausente', () => {
    const root = project({ 'a.js': 'x();\n' }, { hooks: [{ name: 'x', file: 'a.js' }] });
    assert.ok(checkHooks(root).errors.includes('missing hook x in a.js'));
  });

  it('acusa gancho sem END', () => {
    const root = project(
      { 'a.js': `// ${START}: x\ny();\n// ${START}: z\n// ${END}\n` },
      { hooks: [{ name: 'x', file: 'a.js' }, { name: 'z', file: 'a.js' }] },
    );
    assert.ok(checkHooks(root).errors.includes('unterminated hook x in a.js'));
  });

  it('acusa gancho desconhecido', () => {
    const root = project(
      { 'app/a.js': `// ${START}: y\n// ${END}\n` },
      { hooks: [] },
    );
    assert.ok(checkHooks(root).errors.includes('unknown hook y in app/a.js'));
  });

  it('acusa literal de identidade fora de gancho', () => {
    const root = project({ 'app/a.js': 'const n = "teams-for-linux";\n' });
    assert.ok(checkHooks(root).errors.includes('identity literal in app/a.js:1'));
  });

  it('ignora literal em comentário, dentro de gancho e na allowlist', () => {
    const root = project(
      {
        'app/a.js': [
          '// teams-for-linux in a comment',
          ' * Teams for Linux in a block comment',
          `// ${START}: h`,
          'const n = "teams-for-linux";',
          `// ${END}`,
        ].join('\n'),
        'app/b.js': 'const cdn = "/teams-for-linux/custom-bg/";\n',
        'app/c.js': 'const ok = 1;\nconst title = "Teams for Linux Documentation";\n',
      },
      {
        hooks: [{ name: 'h', file: 'app/a.js' }],
        literals: {
          pattern: 'teams-for-linux|teams_for_linux|Teams for Linux',
          scan: 'app',
          allow: [{ file: 'app/b.js' }, { file: 'app/c.js', line: 'Documentation' }],
        },
      },
    );
    assert.deepEqual(checkHooks(root).errors, []);
  });

  it('allowlist por linha não libera o resto do arquivo', () => {
    const root = project(
      { 'app/c.js': 'const a = "Teams for Linux Documentation";\nconst b = "teams-for-linux";\n' },
      {
        literals: {
          pattern: 'teams-for-linux|teams_for_linux|Teams for Linux',
          scan: 'app',
          allow: [{ file: 'app/c.js', line: 'Documentation' }],
        },
      },
    );
    assert.deepEqual(checkHooks(root).errors, ['identity literal in app/c.js:2']);
  });

  it('acusa literal em arquivo extra fora de app/ (package.json)', () => {
    const root = project(
      { 'package.json': '{\n  "desktopName": "teams-for-linux.desktop"\n}\n' },
      { literals: { pattern: 'teams-for-linux|teams_for_linux|Teams for Linux', scan: 'app', files: ['package.json'], allow: [] } },
    );
    assert.deepEqual(checkHooks(root).errors, ['identity literal in package.json:2']);
  });

  it('confere chaves do gancho json', () => {
    const root = project(
      { 'package.json': JSON.stringify({ name: 'x', build: { appId: 'io.github.mayhmemo.teamsty' } }) },
      { hooks: [{ name: 'branding', file: 'package.json', json: { name: 'teamsty', 'build.appId': 'io.github.mayhmemo.teamsty' } }] },
    );
    assert.deepEqual(checkHooks(root).errors, ['json hook branding: name is x, expected teamsty']);
  });
});
