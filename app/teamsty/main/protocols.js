// msteams:// handling. Upstream registers itself as the default handler on
// every start; with both apps installed that would make whichever ran last
// steal meeting links. Teamsty only does it when the user opts in (the
// option arrives with the Teamsty window).
function registerDefaultProtocolClients(app, schemes, execPath, { enabled = false } = {}) {
  if (!enabled) return;
  for (const scheme of schemes) {
    if (!app.isDefaultProtocolClient(scheme, execPath)) {
      app.setAsDefaultProtocolClient(scheme, execPath);
    }
  }
}

module.exports = { registerDefaultProtocolClients };
