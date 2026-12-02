// Which themes are on, and in what order they apply. Stored under the
// `themes` key ({ enabled, urls }) shared with remote.js.
function createThemeState(store) {
  const read = () => ({ enabled: [], urls: [], ...store.get("themes", {}) });
  const write = (enabled) => store.set("themes", { ...read(), enabled });

  return {
    enabled: () => [...read().enabled],
    setEnabled(id, on) {
      const current = read().enabled;
      if (on === current.includes(id)) return; // already in place
      write(on ? [...current, id] : current.filter((e) => e !== id));
    },
    move(id, toIndex) {
      const current = read().enabled;
      const from = current.indexOf(id);
      if (from === -1) return;
      current.splice(from, 1);
      current.splice(Math.max(0, Math.min(toIndex, current.length)), 0, id);
      write(current);
    },
  };
}

module.exports = { createThemeState };
