// Teamsty identity: every name that must differ from teams-for-linux so both
// apps can be installed and run at the same time. Upstream files read these
// values from inside TEAMSTY-HOOK blocks.
module.exports = Object.freeze({
  appName: "Teamsty",
  desktopName: "teamsty.desktop",
  executableName: "teamsty",
  iconName: "teamsty",
  dbusName: "com.github.mayhmemo.teamsty",
  systemConfigPath: "/etc/teamsty/config.json",
  idleStateFile: "/tmp/teamsty-idle-state-$USER",
  mqttClientId: "teamsty",
  repository: "mayhmemo/teamsty",
});
