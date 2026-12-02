#!/usr/bin/env node
// Verifies Teamsty's seams in upstream files after every upstream merge:
// expected TEAMSTY-HOOK blocks exist and are closed, no unknown blocks exist,
// JSON hooks keep their values, and no new teams-for-linux identity literal
// appeared outside a hook or the allowlist. See docs/TEAMSTY.md.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const START_RE = /TEAMSTY-HOOK:\s*([\w*-]+)/;
const END_RE = /TEAMSTY-HOOK-END/;

function parseHooks(text) {
  const found = new Map(); // name -> { closed, startLine }
  const hookLines = new Set();
  let open = null;
  text.split("\n").forEach((line, i) => {
    if (END_RE.test(line)) {
      if (open) found.get(open).closed = true;
      hookLines.add(i);
      open = null;
      return;
    }
    const start = START_RE.exec(line);
    if (start) {
      open = start[1];
      found.set(open, { closed: false, startLine: i + 1 });
    }
    if (open) hookLines.add(i);
  });
  return { found, hookLines };
}

function getPath(obj, dotted) {
  return dotted.split(".").reduce((o, k) => (o == null ? undefined : o[k]), obj);
}

function listJs(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return e.name === "node_modules" ? [] : listJs(p);
    return e.name.endsWith(".js") ? [p] : [];
  });
}

function isComment(line) {
  const t = line.trim();
  return t.startsWith("//") || t.startsWith("*") || t.startsWith("/*");
}

export function checkHooks(rootDir) {
  const config = JSON.parse(fs.readFileSync(path.join(rootDir, "scripts", "teamsty-hooks.json"), "utf8"));
  const errors = [];
  const rel = (p) => path.relative(rootDir, p).split(path.sep).join("/");
  const read = (file) => {
    const p = path.join(rootDir, file);
    return fs.existsSync(p) ? fs.readFileSync(p, "utf8") : null;
  };

  const known = new Set(config.hooks.map((h) => h.name));

  for (const hook of config.hooks) {
    const text = read(hook.file);
    if (hook.json) {
      const data = text == null ? {} : JSON.parse(text);
      for (const [key, expected] of Object.entries(hook.json)) {
        const actual = getPath(data, key);
        if (actual !== expected) {
          errors.push(`json hook ${hook.name}: ${key} is ${actual}, expected ${expected}`);
        }
      }
      continue;
    }
    const entry = text == null ? null : parseHooks(text).found.get(hook.name);
    if (!entry) errors.push(`missing hook ${hook.name} in ${hook.file}`);
    else if (!entry.closed) errors.push(`unterminated hook ${hook.name} in ${hook.file}`);
  }

  const { pattern, scan, files = [], allow = [] } = config.literals;
  const literal = new RegExp(pattern);
  const extra = files.map((f) => path.join(rootDir, f)).filter((f) => fs.existsSync(f));
  for (const file of [...listJs(path.join(rootDir, scan)), ...extra]) {
    const name = rel(file);
    const text = fs.readFileSync(file, "utf8");
    const { found, hookLines } = parseHooks(text);
    for (const hookName of found.keys()) {
      if (!known.has(hookName)) errors.push(`unknown hook ${hookName} in ${name}`);
    }
    const rules = allow.filter((a) => a.file === name);
    if (rules.some((a) => !a.line)) continue;
    text.split("\n").forEach((line, i) => {
      if (!literal.test(line) || isComment(line) || hookLines.has(i)) return;
      if (rules.some((a) => line.includes(a.line))) return;
      errors.push(`identity literal in ${name}:${i + 1}`);
    });
  }

  return { errors };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const i = process.argv.indexOf("--root");
  const root = i > -1 ? path.resolve(process.argv[i + 1]) : path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const { errors } = checkHooks(root);
  for (const e of errors) console.error(`TEAMSTY-CHECK: ${e}`);
  if (errors.length) process.exit(1);
  console.log("TEAMSTY-CHECK: ok");
}
