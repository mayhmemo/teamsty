'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const identity = require('../../app/teamsty/identity');

describe('teamsty identity', () => {
  it('expõe a identidade do Teamsty', () => {
    assert.equal(identity.appName, 'Teamsty');
    assert.equal(identity.desktopName, 'teamsty.desktop');
    assert.equal(identity.executableName, 'teamsty');
    assert.equal(identity.iconName, 'teamsty');
    assert.equal(identity.dbusName, 'com.github.mayhmemo.teamsty');
    assert.equal(identity.systemConfigPath, '/etc/teamsty/config.json');
    assert.equal(identity.idleStateFile, '/tmp/teamsty-idle-state-$USER');
    assert.equal(identity.mqttClientId, 'teamsty');
    assert.equal(identity.repository, 'mayhmemo/teamsty');
  });

  it('é imutável', () => {
    assert.ok(Object.isFrozen(identity));
  });
});
