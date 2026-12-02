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

  it('themeIcon usa o nome do Teamsty quando não há .desktop instalado', (t) => {
    const os = require('node:os');
    const fs = require('node:fs');
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'teamsty-icon-'));
    const previous = process.env.XDG_DATA_HOME;
    process.env.XDG_DATA_HOME = tmp;
    t.after(() => {
      if (previous === undefined) delete process.env.XDG_DATA_HOME;
      else process.env.XDG_DATA_HOME = previous;
    });
    const modulePath = require.resolve('../../app/menus/themeIcon');
    delete require.cache[modulePath];
    assert.equal(require(modulePath).iconName(), 'teamsty');
  });

  describe('links msteams://', () => {
    const fakeApp = () => {
      const calls = [];
      return {
        calls,
        isDefaultProtocolClient: () => false,
        setAsDefaultProtocolClient: (...args) => calls.push(args),
      };
    };

    it('não se registra como manipulador padrão por default', () => {
      const { registerDefaultProtocolClients } = require('../../app/teamsty/main/protocols');
      const app = fakeApp();
      registerDefaultProtocolClients(app, ['msteams', 'web+msteams'], '/opt/teamsty/teamsty');
      assert.deepEqual(app.calls, []);
    });

    it('registra quando habilitado', () => {
      const { registerDefaultProtocolClients } = require('../../app/teamsty/main/protocols');
      const app = fakeApp();
      registerDefaultProtocolClients(app, ['msteams'], '/opt/teamsty/teamsty', { enabled: true });
      assert.deepEqual(app.calls, [['msteams', '/opt/teamsty/teamsty']]);
    });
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
