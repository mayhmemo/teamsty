"use strict";
// One MutationObserver for every plugin on the page. observe(selector, fn)
// calls fn once for each element that matches now or appears later
// (descendants of added nodes included). The observer runs only while
// someone is subscribed.

const { own } = require("./own");

function createSharedObserver(options) {
  const document = own(options, "document");
  const MutationObserver = own(options, "MutationObserver");
  const onError = own(options, "onError") ?? (() => {});
  const subscriptions = new Set();
  let mo = null;

  function visit(sub, node) {
    if (!sub.active || node?.nodeType === 3) return;
    const candidates = [];
    if (typeof node.matches === "function" && node.matches(sub.selector)) candidates.push(node);
    if (typeof node.querySelectorAll === "function") candidates.push(...node.querySelectorAll(sub.selector));
    for (const el of candidates) {
      if (!sub.active || sub.seen.has(el)) continue;
      sub.seen.add(el);
      try {
        sub.fn(el);
      } catch (err) {
        onError(sub.selector, err);
      }
    }
  }

  function onMutations(records) {
    for (const record of records) {
      for (const node of record.addedNodes ?? []) {
        for (const sub of [...subscriptions]) visit(sub, node);
      }
    }
  }

  function ensure() {
    if (mo) return;
    mo = new MutationObserver(onMutations);
    mo.observe(document.documentElement, { childList: true, subtree: true });
  }

  return {
    observe(selector, fn) {
      const sub = { selector, fn, seen: new WeakSet(), active: true };
      subscriptions.add(sub);
      ensure();
      visit(sub, document.documentElement);
      return () => {
        sub.active = false;
        subscriptions.delete(sub);
        if (subscriptions.size === 0 && mo) {
          mo.disconnect();
          mo = null;
        }
      };
    },
    disconnect() {
      for (const sub of subscriptions) sub.active = false;
      subscriptions.clear();
      mo?.disconnect();
      mo = null;
    },
  };
}

module.exports = { createSharedObserver };
