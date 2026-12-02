'use strict';

const { describe, it, before } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const identity = require('../../app/teamsty/identity');

describe('teamsty identity hooks', () => {
  it('getSystemConfigFilePath usa /etc/teamsty', () => {
    const { getSystemConfigFilePath } = require('../../app/config');
    assert.equal(getSystemConfigFilePath(), '/etc/teamsty/config.json');
  });

  it('default do idle aponta para /tmp/teamsty-idle-state-$USER', () => {
    const options = require('../../app/config/options');
    assert.equal(options.idleDetection.default.stateFile, '/tmp/teamsty-idle-state-$USER');
  });

  it('default do mqtt.clientId é teamsty', () => {
    const options = require('../../app/config/options');
    assert.equal(options.mqtt.default.clientId, 'teamsty');
  });

  it('D-Bus usa o nome do Teamsty fora do Flatpak', () => {
    const DBusControlService = require('../../app/dbus/controlService');
    const service = new DBusControlService({}, { dbus: {}, env: {} });
    assert.equal(service.busName, identity.dbusName);
  });

  it('D-Bus mantém FLATPAK_ID quando presente', () => {
    const DBusControlService = require('../../app/dbus/controlService');
    const service = new DBusControlService({}, { dbus: {}, env: { FLATPAK_ID: 'org.example.App' } });
    assert.equal(service.busName, 'org.example.App');
  });

  it('D-Bus respeita busName explícito da config', () => {
    const DBusControlService = require('../../app/dbus/controlService');
    const service = new DBusControlService({}, { dbus: {}, env: {}, busName: 'custom.Name' });
    assert.equal(service.busName, 'custom.Name');
  });

  describe('no repositório', () => {
    let checkHooks;
    before(async () => {
      ({ checkHooks } = await import('../../scripts/teamsty-check-hooks.mjs'));
    });

    it('não sobra literal de identidade do upstream', () => {
      const { errors } = checkHooks(path.resolve(__dirname, '..', '..'));
      assert.deepEqual(errors, []);
    });
  });
});
