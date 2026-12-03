'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { ICONS, iconSvg, iconButton } = require('../../app/teamsty/settings-ui/icons');

const SVG_NS = 'http://www.w3.org/2000/svg';
const NAMES = ['puzzle', 'paint', 'code', 'info', 'up', 'down', 'delete', 'refresh', 'folder', 'copy', 'back', 'add', 'upload', 'warning', 'error', 'settings', 'open'];

// Minimal DOM stand-in: enough for icons.js to build elements.
function fakeNode(tag, ns = null) {
  const attrs = new Map();
  const listeners = {};
  return {
    tagName: tag,
    namespaceURI: ns,
    children: [],
    disabled: false,
    type: '',
    className: '',
    setAttribute(k, v) { attrs.set(k, String(v)); },
    getAttribute(k) { return attrs.has(k) ? attrs.get(k) : null; },
    append(...nodes) { this.children.push(...nodes); },
    addEventListener(ev, fn) { (listeners[ev] ??= []).push(fn); },
    click() { for (const fn of listeners.click ?? []) fn({}); },
  };
}
const doc = {
  createElement: (tag) => fakeNode(tag),
  createElementNS: (ns, tag) => fakeNode(tag, ns),
};

describe('teamsty settings ui: ícones', () => {
  it('todo ícone tem ao menos um path', () => {
    for (const name of NAMES) {
      assert.ok(Array.isArray(ICONS[name]) && ICONS[name].length > 0, name);
      for (const d of ICONS[name]) assert.match(d, /^[Mm][\d\s.,\-MmLlHhVvCcSsQqTtAaZz]+$/, name);
    }
  });

  it('iconSvg monta svg decorativo', () => {
    const svg = iconSvg(doc, 'copy');
    assert.equal(svg.namespaceURI, SVG_NS);
    assert.equal(svg.getAttribute('viewBox'), '0 0 20 20');
    assert.equal(svg.getAttribute('aria-hidden'), 'true');
    assert.equal(svg.getAttribute('focusable'), 'false');
    assert.equal(svg.children.length, ICONS.copy.length);
    for (const path of svg.children) {
      assert.equal(path.namespaceURI, SVG_NS);
      assert.equal(path.getAttribute('fill'), 'currentColor');
    }
  });

  it('iconSvg recusa nome desconhecido', () => {
    assert.throws(() => iconSvg(doc, 'nada'), /unknown icon/);
  });

  it('iconButton tem nome acessível', () => {
    let clicks = 0;
    const button = iconButton(doc, 'delete', 'Remover Tema', { onClick: () => clicks++, disabled: true, className: 'extra' });
    assert.equal(button.tagName, 'button');
    assert.equal(button.type, 'button');
    assert.equal(button.getAttribute('aria-label'), 'Remover Tema');
    assert.equal(button.getAttribute('title'), 'Remover Tema');
    assert.match(button.className, /\bicon-button\b/);
    assert.match(button.className, /\bextra\b/);
    assert.equal(button.disabled, true);
    assert.equal(button.children[0].namespaceURI, SVG_NS);
    button.click();
    assert.equal(clicks, 1);
  });
});
