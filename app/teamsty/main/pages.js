// The Teams pages (root window and profile views) that loaded Teamsty's page
// side, and which profile each belongs to. The profile is remembered when a
// profile view is created, before its page can say hello.
const { profileKey } = require("./plugins/storage");

function createPageRegistry() {
  const profiles = new Map(); // webContents id -> profile id
  const live = new Map(); // webContents id -> webContents

  const alive = () => [...live.values()].filter((wc) => !wc.isDestroyed());
  const keyOf = (wc) => profileKey(profiles.get(wc.id) ?? null);

  return {
    rememberProfile(wcId, profileId) {
      profiles.set(wcId, profileId);
    },
    // Pop-outs and webview guests opened by a profile view belong to it.
    rememberDescendant(wc, profileId) {
      const id = wc.id;
      profiles.set(id, profileId);
      wc.once("destroyed", () => profiles.delete(id));
    },
    add(wc) {
      if (live.has(wc.id)) return;
      live.set(wc.id, wc);
      wc.once("destroyed", () => {
        live.delete(wc.id);
        profiles.delete(wc.id);
      });
    },
    broadcast(channel, payload) {
      for (const wc of alive()) wc.send(channel, payload);
    },
    sendTo(key, channel, payload) {
      for (const wc of alive()) if (keyOf(wc) === key) wc.send(channel, payload);
    },
    profileKeyOf: keyOf,
    // One entry per profile that has a live Teams page (profileId null = root window).
    liveProfiles() {
      const seen = new Map();
      for (const wc of alive()) {
        const key = keyOf(wc);
        if (!seen.has(key)) seen.set(key, { key, profileId: profiles.get(wc.id) ?? null });
      }
      return [...seen.values()];
    },
    all: alive,
    size: () => live.size,
  };
}

let registry = null;

function getPageRegistry() {
  registry ??= createPageRegistry();
  return registry;
}

module.exports = { createPageRegistry, getPageRegistry };
