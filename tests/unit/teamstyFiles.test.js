'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { writePrivate } = require('../../app/teamsty/main/files');

describe('teamsty writePrivate', () => {
  it('arquivo novo e arquivo sobrescrito ficam só para o dono', async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'teamsty-files-'));
    try {
      const fresh = path.join(tmp, 'novo.json');
      await writePrivate(fresh, 'a');
      assert.equal(fs.statSync(fresh).mode & 0o777, 0o600);
      const old = path.join(tmp, 'velho.json');
      fs.writeFileSync(old, 'x', { mode: 0o644 });
      fs.chmodSync(old, 0o644);
      await writePrivate(old, 'b');
      assert.equal(fs.readFileSync(old, 'utf8'), 'b');
      assert.equal(fs.statSync(old).mode & 0o777, 0o600);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});
