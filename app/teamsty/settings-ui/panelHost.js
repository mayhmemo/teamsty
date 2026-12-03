// Relay between a plugin panel (a sandboxed iframe in the Teamsty window) and
// the preload API. The panel only talks through postMessage, only messages
// from its own frame are answered, and the plugin id is fixed by the host, so
// a panel cannot call another plugin.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.TeamstyPanelHost = factory();
})(typeof globalThis !== "undefined" ? globalThis : this, () => {
  "use strict";

  const isString = (v) => typeof v === "string";
  const own = (obj, key) => (Object.hasOwn(obj, key) ? obj[key] : undefined);

  function createPanelHost({ pluginId, frameWindow, api, post }) {
    const ops = {
      profiles: () => api.panelProfiles(pluginId).then((value) => ({ ok: true, value })),
      call: (msg) => {
        const profile = own(msg, "profile");
        const method = own(msg, "method");
        const args = own(msg, "args");
        if (!isString(profile) || !isString(method) || !Array.isArray(args)) return null;
        return api.panelCall(pluginId, profile, method, args);
      },
      saveFile: (msg) => {
        const name = own(msg, "name");
        const text = own(msg, "text");
        if (!isString(name) || !isString(text)) return null;
        return api.saveFile(name, text).then((r) => ({ ok: true, value: { saved: !!r?.saved } }));
      },
      copy: (msg) => {
        const text = own(msg, "text");
        if (!isString(text)) return null;
        return api.copyText(text).then(() => ({ ok: true, value: null }));
      },
    };

    function reply(id, result) {
      const msg = { teamstyPanel: 1, id, ok: !!result?.ok };
      if (msg.ok) msg.value = result.value;
      else {
        msg.code = isString(result?.code) ? result.code : "io";
        if (isString(result?.message)) msg.message = result.message;
      }
      post(msg);
    }

    function onMessage(event) {
      if (!event || event.source !== frameWindow) return;
      const data = event.data;
      if (!data || typeof data !== "object" || own(data, "teamstyPanel") !== 1) return;
      const id = own(data, "id");
      const op = own(data, "op");
      const run = isString(op) && Object.hasOwn(ops, op) ? ops[op] : null;
      let pending;
      try {
        pending = run ? run(data) : null;
      } catch {
        pending = Promise.reject(new Error("panel op"));
      }
      if (!pending) {
        reply(id, { ok: false, code: "invalid" });
        return;
      }
      Promise.resolve(pending).then(
        (result) => reply(id, result),
        (error) => {
          console.error(`[teamsty] Panel operation failed (${error?.name ?? typeof error})`);
          reply(id, { ok: false, code: "io" });
        },
      );
    }

    return { onMessage };
  }

  return { createPanelHost };
});
