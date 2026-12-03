#!/usr/bin/env node
// Copia o núcleo do teams-decor (extension/lib, decorations e as telas popup/opções) para o
// plugin Decor do Teamsty e registra de qual commit veio. A cópia nunca é editada à mão: mudanças
// de comportamento vão no teams-decor, e este script as traz.
//
//   npm run teamsty:sync-decor                    origem ../teams-decor
//   node scripts/sync-decor-lib.mjs --from <dir>  outra origem
//   node scripts/sync-decor-lib.mjs --check       confere a cópia com o SOURCE.json
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const { values: args } = parseArgs({
  options: {
    from: { type: "string", default: path.join(ROOT, "..", "teams-decor") },
    to: { type: "string", default: path.join(ROOT, "app", "teamsty", "plugins", "decor") },
    check: { type: "boolean", default: false },
  },
});

// Origem (dentro de extension/) -> destino (dentro do plugin). Pastas copiam tudo o que têm.
const DIRS = ["lib", "decorations"];
const FILES = { "popup.html": "popup.html", "popup.js": "popup.js", "options.html": "options.html", "options.js": "options.js", "content.css": "style.css" };

const sha256 = (file) => createHash("sha256").update(fs.readFileSync(file)).digest("hex");
const sourceFile = path.join(args.to, "SOURCE.json");

function fail(message) {
  console.error(message);
  process.exit(1);
}

function readSource() {
  try {
    return JSON.parse(fs.readFileSync(sourceFile, "utf8"));
  } catch {
    return null;
  }
}

function listFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    if (e.name.startsWith(".")) return [];
    const full = path.join(dir, e.name);
    return e.isDirectory() ? listFiles(full) : [full];
  });
}

if (args.check) {
  const source = readSource();
  if (!source?.files) fail(`SOURCE.json ausente ou inválido em ${args.to}`);
  const bad = Object.entries(source.files).filter(([rel, hash]) => {
    const file = path.join(args.to, rel);
    return !fs.existsSync(file) || sha256(file) !== hash;
  });
  if (bad.length) {
    console.log("Arquivos do Decor diferentes do teams-decor (não edite a cópia; rode npm run teamsty:sync-decor):");
    for (const [rel] of bad) console.log(`  ${rel}`);
    process.exit(1);
  }
  console.log(`Decor confere com teams-decor ${source.version} (${source.commit.slice(0, 7)}).`);
  process.exit(0);
}

const ext = path.join(args.from, "extension");
const git = (...a) => execFileSync("git", ["-C", args.from, ...a], { encoding: "utf8" }).trim();
let dirty;
try {
  dirty = git("status", "--porcelain", "--", "extension");
} catch {
  fail(`${args.from} não é um repositório git do teams-decor.`);
}
if (dirty) fail(`O teams-decor tem mudanças não commitadas em extension/. Faça commit antes de copiar:\n${dirty}`);

const commit = git("rev-parse", "HEAD");
const { version } = JSON.parse(fs.readFileSync(path.join(ext, "manifest.json"), "utf8"));

// Tira só o que a cópia anterior trouxe: os adaptadores do Teamsty ficam.
for (const rel of Object.keys(readSource()?.files ?? {})) fs.rmSync(path.join(args.to, rel), { force: true });

const files = {};
const copy = (src, rel) => {
  const dest = path.join(args.to, rel);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(src, dest);
  files[rel.split(path.sep).join("/")] = sha256(dest);
};
for (const dir of DIRS) for (const src of listFiles(path.join(ext, dir))) copy(src, path.relative(ext, src));
for (const [src, rel] of Object.entries(FILES)) copy(path.join(ext, src), rel);

const sorted = Object.fromEntries(Object.entries(files).sort(([a], [b]) => a.localeCompare(b)));
fs.writeFileSync(sourceFile, JSON.stringify({ repo: "teams-decor", commit, version, files: sorted }, null, 2) + "\n");
console.log(`Copiados ${Object.keys(sorted).length} arquivos do teams-decor ${version} (${commit.slice(0, 7)}).`);
