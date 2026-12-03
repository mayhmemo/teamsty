// "Animação de abertura": whether the Teamsty rabbit replaces the Teams
// loading logo. Stored next to the msteams option in the Teamsty store; on
// unless the user turned it off.
function readSplashSetting({ store }) {
  try {
    return store.get("general", {})?.splash !== false;
  } catch {
    return true;
  }
}

function setSplashEnabled(on, { store }) {
  store.set("general", { ...store.get("general", {}), splash: Boolean(on) });
}

module.exports = { readSplashSetting, setSplashEnabled };
