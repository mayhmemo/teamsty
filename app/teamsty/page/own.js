"use strict";
// Page script runs before the preload and can add properties to
// Object.prototype (contextIsolation is off). Every option, module export
// and IPC reply field the page side reads goes through own(), which ignores
// anything inherited.
function own(obj, key, fallback) {
  return obj != null && Object.hasOwn(obj, key) ? obj[key] : fallback;
}

module.exports = { own };
