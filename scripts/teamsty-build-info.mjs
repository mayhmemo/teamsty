#!/usr/bin/env node
// Writes app/teamsty/build-info.json ({ upstreamVersion }) for the "Sobre"
// tab. Run before packaging, with the upstream remote fetched.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { upstreamVersion } from "./teamsty-upstream-version.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const file = path.join(root, "app", "teamsty", "build-info.json");
const info = { upstreamVersion: upstreamVersion({ cwd: root }) };
fs.writeFileSync(file, `${JSON.stringify(info, null, 2)}\n`);
console.log(`teamsty build info: upstream ${info.upstreamVersion}`);
