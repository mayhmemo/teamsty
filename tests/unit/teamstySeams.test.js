'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const { validateIpcChannel } = require('../../app/security/ipcValidator');

describe('teamsty seams', () => {
  describe('IPC', () => {
    it('validateIpcChannel aceita teamsty:ping', () => {
      assert.equal(validateIpcChannel('teamsty:ping', {}), true);
    });

    for (const channel of ['teamsty', 'teamstyx:ping', 'TEAMSTY:ping', 'teamsty:', 'teamsty:Ping']) {
      it(`validateIpcChannel rejeita ${JSON.stringify(channel)}`, (t) => {
        t.mock.method(console, 'warn', () => {});
        assert.equal(validateIpcChannel(channel, {}), false);
      });
    }

    it('validateIpcChannel sanitiza payload de teamsty:*', () => {
      const payload = JSON.parse('{"safe": 1, "__proto__": {"polluted": true}}');
      assert.equal(validateIpcChannel('teamsty:ping', payload), true);
      assert.equal(Object.hasOwn(payload, '__proto__'), false);
      assert.equal(payload.safe, 1);
    });
  });

  describe('stubs', () => {
    it('main.init não lança com argumentos mínimos', () => {
      const main = require('../../app/teamsty/main');
      assert.doesNotThrow(() => main.init({ app: {}, ipcMain: {}, config: {} }));
    });

    it('frames.onFrameLoaded não lança com argumentos mínimos', () => {
      const frames = require('../../app/teamsty/main/frames');
      assert.doesNotThrow(() => frames.onFrameLoaded({}, { profileId: null }));
    });

    it('page.init não lança com argumentos mínimos', () => {
      const page = require('../../app/teamsty/page');
      assert.doesNotThrow(() => page.init({}));
    });
  });

  describe('ganchos', () => {
    it('um erro do Teamsty no gancho frames não propaga para o upstream', (t) => {
      const frames = require('../../app/teamsty/main/frames');
      t.mock.method(frames, 'onFrameLoaded', () => { throw new Error('boom'); });
      t.mock.method(console, 'error', () => {});
      const { teamstyFrameLoaded } = require('../../app/teamsty/main/hooks');
      assert.doesNotThrow(() => teamstyFrameLoaded({}, { profileId: null }));
      assert.equal(console.error.mock.callCount(), 1);
    });
  });
});
