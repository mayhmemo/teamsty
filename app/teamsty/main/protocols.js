// msteams:// handling. Upstream registers itself as the default handler on
// every start; with both apps installed that would make whichever ran last
// steal meeting links. Teamsty only does it when the user turns on
// "Abrir links msteams:// no Teamsty" (store teamsty, general.msteams).
let registered = null; // { app, schemes, execPath }, kept for live toggling

function defaultStore() {
  const { default: Store } = require("electron-store");
  return new Store({ name: "teamsty" });
}

function readMsteamsSetting({ store } = {}) {
  try {
    return (store ?? defaultStore()).get("general", {})?.msteams === true;
  } catch {
    return false;
  }
}

function registerDefaultProtocolClients(app, schemes, execPath, { enabled = readMsteamsSetting() } = {}) {
  registered = { app, schemes, execPath };
  if (!enabled) return;
  for (const scheme of schemes) {
    if (!app.isDefaultProtocolClient(scheme, execPath)) {
      app.setAsDefaultProtocolClient(scheme, execPath);
    }
  }
}

function setMsteamsEnabled(on, { store }) {
  store.set("general", { ...store.get("general", {}), msteams: Boolean(on) });
  if (!registered) return;
  const { app, schemes, execPath } = registered;
  for (const scheme of schemes) {
    const ours = app.isDefaultProtocolClient(scheme, execPath);
    // Turning it off never takes links away from another app.
    if (on && !ours) app.setAsDefaultProtocolClient(scheme, execPath);
    if (!on && ours) app.removeAsDefaultProtocolClient(scheme, execPath);
  }
}

module.exports = { registerDefaultProtocolClients, readMsteamsSetting, setMsteamsEnabled };
