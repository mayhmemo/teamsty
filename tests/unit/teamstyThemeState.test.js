'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert');
const { createThemeState } = require('../../app/teamsty/main/themes/state');

function memoryStore(initial = {}) {
  const data = { ...initial };
  return { get: (k, d) => (k in data ? structuredClone(data[k]) : d), set: (k, v) => { data[k] = structuredClone(v); }, data };
}

describe('teamsty theme state', () => {
  it('ligar acrescenta no fim', () => {
    const state = createThemeState(memoryStore({ themes: { enabled: ['file:a.css'], urls: [] } }));
    state.setEnabled('file:b.css', true);
    state.setEnabled('file:a.css', true);
    assert.deepStrictEqual(state.enabled(), ['file:a.css', 'file:b.css']);
  });

  it('desligar remove', () => {
    const store = memoryStore({ themes: { enabled: ['file:a.css', 'file:b.css'], urls: [{ id: 'url:x', url: 'https://x/y.css' }] } });
    const state = createThemeState(store);
    state.setEnabled('file:a.css', false);
    assert.deepStrictEqual(state.enabled(), ['file:b.css']);
    assert.deepStrictEqual(store.data.themes.urls, [{ id: 'url:x', url: 'https://x/y.css' }]);
  });

  it('move reordena', () => {
    const state = createThemeState(memoryStore({ themes: { enabled: ['a', 'b', 'c'], urls: [] } }));
    state.move('c', 0);
    assert.deepStrictEqual(state.enabled(), ['c', 'a', 'b']);
    state.move('c', 99);
    assert.deepStrictEqual(state.enabled(), ['a', 'b', 'c']);
  });

  it('move de id desligado não faz nada', () => {
    const state = createThemeState(memoryStore({ themes: { enabled: ['a', 'b'], urls: [] } }));
    state.move('z', 0);
    assert.deepStrictEqual(state.enabled(), ['a', 'b']);
  });

  it('começa vazio sem store prévio', () => {
    assert.deepStrictEqual(createThemeState(memoryStore()).enabled(), []);
  });
});
