#!/usr/bin/env node
// Prints the teams-for-linux version this Teamsty build is based on: the
// package.json version at the merge-base between HEAD and upstream/main.
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

export function upstreamVersion({ cwd = process.cwd(), ref = "upstream/main" } = {}) {
  const git = (...args) => execFileSync("git", args, { cwd, encoding: "utf8" }).trim();
  const base = git("merge-base", "HEAD", ref);
  return JSON.parse(git("show", `${base}:package.json`)).version;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  console.log(upstreamVersion());
}
