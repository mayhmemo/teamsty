'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const { getAbout } = require('../../app/teamsty/main/buildInfo');

const buildInfoPath = path.resolve(__dirname, '../../app/teamsty/build-info.json');

describe('teamsty build info', () => {
  it('getAbout lê build-info.json', () => {
    const reads = [];
    const readFile = (file) => {
      reads.push(file);
      return JSON.stringify({ upstreamVersion: '2.33.1' });
    };
    assert.deepStrictEqual(getAbout({ appVersion: '0.1.0', readFile }), {
      version: '0.1.0',
      upstreamVersion: '2.33.1',
      repository: 'mayhmemo/teamsty',
    });
    assert.deepStrictEqual(reads, [buildInfoPath]);
  });

  it('getAbout sem build-info devolve upstreamVersion null', () => {
    const readFile = () => {
      throw Object.assign(new Error('missing'), { code: 'ENOENT' });
    };
    assert.strictEqual(getAbout({ appVersion: '0.1.0', readFile }).upstreamVersion, null);
  });

  it('getAbout com build-info inválido devolve upstreamVersion null', () => {
    assert.strictEqual(getAbout({ appVersion: '0.1.0', readFile: () => '{oops' }).upstreamVersion, null);
    assert.strictEqual(getAbout({ appVersion: '0.1.0', readFile: () => '{"upstreamVersion":3}' }).upstreamVersion, null);
  });
});
