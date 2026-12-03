'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { createLogBuffer } = require('../../app/teamsty/main/logBuffer');

describe('teamsty log buffer', () => {
  it('guarda em ordem e corta nas 200 mais novas', () => {
    const logs = createLogBuffer({ now: () => 1 });
    for (let i = 1; i <= 205; i++) logs.add('info', 'alfa', [`linha ${i}`]);
    const list = logs.list();
    assert.equal(list.length, 200);
    assert.equal(list[0].text, 'linha 6');
    assert.deepEqual(list[199], { time: 1, level: 'info', source: 'alfa', text: 'linha 205' });
  });

  it('junta os args como texto', () => {
    const logs = createLogBuffer();
    logs.add('info', 'alfa', ['a', 1, { b: 2 }]);
    assert.equal(logs.list()[0].text, 'a 1 {"b":2}');
  });

  it('Error vira nome e mensagem', () => {
    const logs = createLogBuffer();
    logs.add('error', 'alfa', [new TypeError('quebrou')]);
    assert.equal(logs.list()[0].text, 'TypeError: quebrou');
  });

  it('valor circular não lança', () => {
    const logs = createLogBuffer();
    const a = {};
    a.a = a;
    logs.add('warn', 'alfa', [a]);
    assert.equal(logs.list()[0].text, '[objeto]');
  });

  it('corta texto longo', () => {
    const logs = createLogBuffer();
    logs.add('info', 'alfa', ['x'.repeat(600)]);
    const { text } = logs.list()[0];
    assert.equal(text.length, 500);
    assert.ok(text.endsWith('…'));
  });

  it('level desconhecido vira info', () => {
    const logs = createLogBuffer();
    logs.add('debug', 'alfa', ['oi']);
    assert.equal(logs.list()[0].level, 'info');
  });

  it('list devolve cópia', () => {
    const logs = createLogBuffer();
    logs.add('info', 'alfa', ['oi']);
    logs.list().pop();
    logs.list()[0].text = 'mudou';
    assert.equal(logs.list().length, 1);
    assert.equal(logs.list()[0].text, 'oi');
  });

  it('clear esvazia', () => {
    const logs = createLogBuffer();
    logs.add('info', 'alfa', ['oi']);
    logs.clear();
    assert.deepEqual(logs.list(), []);
  });
});
