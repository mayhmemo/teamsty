// teamsty-plugin://<id>/<file>: how plugin panels reach their own files. A
// panel is a sandboxed iframe with an opaque origin, which Chromium does not let
// load file:// subresources; a privileged scheme serves them instead, and only
// from the folder of an enabled plugin that has a panel.
const fs = require("node:fs");
const path = require("node:path");

const SCHEME = "teamsty-plugin";

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".woff2": "font/woff2",
};

// Panels talk to Teamsty only through postMessage: no network, no plugins, no
// frames of their own, and only the parent window may embed them.
const PANEL_CSP = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self'",
  "connect-src 'none'",
  "form-action 'none'",
  "base-uri 'none'",
].join("; ");

function registerPrivileged(protocol) {
  protocol.registerSchemesAsPrivileged([{ scheme: SCHEME, privileges: { standard: true, secure: true } }]);
}

function panelUrl(id, dir, file) {
  const rel = path.relative(dir, file).split(path.sep).map(encodeURIComponent).join("/");
  return `${SCHEME}://${id}/${rel}`;
}

const reply = (status) => new Response(null, { status });

function createSchemeHandler({ panelDir, readFile = fs.promises.readFile, realpath = fs.promises.realpath }) {
  async function resolve(url) {
    let parsed;
    try {
      parsed = new URL(url);
    } catch {
      return null;
    }
    if (parsed.protocol !== `${SCHEME}:`) return null;
    const dir = panelDir(parsed.hostname);
    if (!dir) return null;
    let rel;
    try {
      rel = decodeURIComponent(parsed.pathname);
    } catch {
      return null;
    }
    if (rel.includes("\0")) return null;
    try {
      const root = await realpath(dir);
      const full = await realpath(path.join(root, rel));
      const inside = path.relative(root, full);
      if (!inside || inside.startsWith("..") || path.isAbsolute(inside)) return null;
      return full;
    } catch {
      return null;
    }
  }

  return async function handle(request) {
    if (request.method !== "GET" && request.method !== "HEAD") return reply(405);
    const file = await resolve(request.url);
    const type = file && MIME[path.extname(file).toLowerCase()];
    if (!type) return reply(404);
    let body;
    try {
      body = await readFile(file);
    } catch {
      return reply(404);
    }
    const headers = { "content-type": type, "x-content-type-options": "nosniff", "cache-control": "no-store" };
    if (type.startsWith("text/html")) headers["content-security-policy"] = PANEL_CSP;
    return new Response(body, { status: 200, headers });
  };
}

module.exports = { SCHEME, registerPrivileged, panelUrl, createSchemeHandler };
