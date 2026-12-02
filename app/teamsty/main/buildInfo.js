// Data for the "Sobre" tab. build-info.json is written at release time by
// scripts/teamsty-build-info.mjs; local builds without it show "desconhecida".
const fs = require("node:fs");
const path = require("node:path");
const { repository } = require("../identity");

const BUILD_INFO = path.join(__dirname, "..", "build-info.json");

function readUpstreamVersion(readFile) {
  try {
    const { upstreamVersion } = JSON.parse(readFile(BUILD_INFO, "utf8"));
    return typeof upstreamVersion === "string" ? upstreamVersion : null;
  } catch {
    return null;
  }
}

function getAbout({ appVersion, readFile = fs.readFileSync }) {
  return { version: appVersion, upstreamVersion: readUpstreamVersion(readFile), repository };
}

module.exports = { getAbout };
