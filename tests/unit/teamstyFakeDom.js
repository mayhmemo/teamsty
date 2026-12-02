'use strict';
// Minimal DOM for Teamsty page tests: elements, simple selectors
// (tag, #id, .class, [attr="value"]) and an async MutationObserver.

const SIMPLE = /^([a-zA-Z][\w-]*)?((?:#[\w-]+|\.[\w-]+|\[[\w-]+(?:="[^"]*")?\])*)$/;

function parse(selector) {
  const m = SIMPLE.exec(selector.trim());
  if (!m) throw new Error(`fake dom: unsupported selector ${selector}`);
  const parts = [...m[2].matchAll(/#([\w-]+)|\.([\w-]+)|\[([\w-]+)(?:="([^"]*)")?\]/g)];
  return (el) =>
    (!m[1] || el.tagName === m[1].toUpperCase()) &&
    parts.every(([, id, cls, attr, value]) => {
      if (id) return el.getAttribute('id') === id;
      if (cls) return (el.getAttribute('class') ?? '').split(/\s+/).includes(cls);
      return value === undefined ? el.hasAttribute(attr) : el.getAttribute(attr) === value;
    });
}

function createDocument() {
  const observers = new Set();
  const notify = (record) => {
    for (const o of observers) o.queue(record);
  };

  class Element {
    constructor(tag) {
      this.tagName = tag.toUpperCase();
      this.attributes = new Map();
      this.children = [];
      this.parentNode = null;
      this.textContent = '';
      this.listeners = new Map();
      this.ownerDocument = doc;
    }
    setAttribute(k, v) { this.attributes.set(k, String(v)); }
    getAttribute(k) { return this.attributes.has(k) ? this.attributes.get(k) : null; }
    hasAttribute(k) { return this.attributes.has(k); }
    removeAttribute(k) { this.attributes.delete(k); }
    get id() { return this.getAttribute('id') ?? ''; }
    set id(v) { this.setAttribute('id', v); }
    get className() { return this.getAttribute('class') ?? ''; }
    set className(v) { this.setAttribute('class', v); }
    set title(v) { this.setAttribute('title', v); }
    get title() { return this.getAttribute('title') ?? ''; }
    get isConnected() { let n = this; while (n.parentNode) n = n.parentNode; return n === doc.documentElement; }
    appendChild(node) { return this.insertBefore(node, null); }
    append(...nodes) { for (const n of nodes) this.appendChild(n); }
    insertBefore(node, ref) {
      node.remove();
      const i = ref ? this.children.indexOf(ref) : -1;
      if (i === -1) this.children.push(node); else this.children.splice(i, 0, node);
      node.parentNode = this;
      if (this.isConnected) notify({ addedNodes: [node], removedNodes: [] });
      return node;
    }
    after(node) { this.parentNode.insertBefore(node, this.nextSibling); }
    get nextSibling() { const s = this.parentNode?.children; return s ? s[s.indexOf(this) + 1] ?? null : null; }
    remove() {
      if (!this.parentNode) return;
      const wasConnected = this.isConnected;
      const p = this.parentNode;
      p.children.splice(p.children.indexOf(this), 1);
      this.parentNode = null;
      if (wasConnected) notify({ addedNodes: [], removedNodes: [this] });
    }
    contains(node) { for (let n = node; n; n = n.parentNode) if (n === this) return true; return false; }
    matches(selector) { return parse(selector)(this); }
    querySelectorAll(selector) {
      const test = parse(selector);
      const out = [];
      const walk = (el) => { for (const c of el.children) { if (test(c)) out.push(c); walk(c); } };
      walk(this);
      return out;
    }
    querySelector(selector) { return this.querySelectorAll(selector)[0] ?? null; }
    addEventListener(type, fn) { if (!this.listeners.has(type)) this.listeners.set(type, new Set()); this.listeners.get(type).add(fn); }
    removeEventListener(type, fn) { this.listeners.get(type)?.delete(fn); }
    dispatch(type, event = {}) { for (const fn of this.listeners.get(type) ?? []) fn({ type, preventDefault() {}, stopPropagation() {}, ...event }); }
    click() { this.dispatch('click'); }
    set innerHTML(_v) { throw new TypeError("This document requires 'TrustedHTML' assignment."); }
  }

  const doc = {
    createElement: (tag) => new Element(tag),
    createElementNS: (_ns, tag) => new Element(tag),
    querySelector: (s) => doc.documentElement.querySelector(s),
    querySelectorAll: (s) => doc.documentElement.querySelectorAll(s),
    getElementById: (id) => doc.documentElement.querySelector(`#${id}`),
  };
  doc.documentElement = new Element('html');
  doc.head = new Element('head');
  doc.body = new Element('body');
  doc.documentElement.children.push(doc.head, doc.body);
  doc.head.parentNode = doc.documentElement;
  doc.body.parentNode = doc.documentElement;

  class MutationObserver {
    constructor(callback) { this.callback = callback; this.records = []; this.active = false; }
    observe() { this.active = true; observers.add(this); }
    disconnect() { this.active = false; observers.delete(this); this.records = []; }
    queue(record) {
      this.records.push(record);
      if (this.records.length === 1) queueMicrotask(() => { const r = this.records; this.records = []; if (this.active && r.length) this.callback(r); });
    }
  }

  const el = (tag, attrs = {}, children = []) => {
    const e = new Element(tag);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
    for (const c of children) e.appendChild(c);
    return e;
  };

  return { document: doc, MutationObserver, el, observerCount: () => observers.size, flush: () => new Promise((r) => setTimeout(r, 0)) };
}

module.exports = { createDocument };
